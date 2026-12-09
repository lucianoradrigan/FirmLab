# Etapa 16.6: a stand-in for paho-mqtt 2.x (https://pypi.org/project/paho-mqtt/) in the browser,
# written here, not copied. The browser has no sockets, so the "broker" lives inside this Python
# process: every Client of the program talks to the same in-memory broker, whatever host it names.
# It keeps the parts of paho the course's blocks use (mqtt-telemetry-sub): Client with
# CallbackAPIVersion.VERSION2, connect, subscribe with + and #, publish with QoS 0/1 and retain,
# the on_connect / on_message callbacks, loop_start / loop / loop_forever / disconnect.
# Not modelled: the network itself (no loss, no latency: the IoT project's simulation does that),
# QoS 2, sessions that survive a disconnect, TLS and authentication.
import enum

MQTT_ERR_SUCCESS = 0
MQTT_ERR_NO_CONN = 4


class CallbackAPIVersion(enum.Enum):
    VERSION1 = 1
    VERSION2 = 2


class ReasonCode(int):
    """paho 2.x hands callbacks a ReasonCode; 0 is Success."""

    def __new__(cls, value=0):
        return super().__new__(cls, value)

    @property
    def is_failure(self):
        return self != 0

    def __str__(self):
        return "Success" if self == 0 else f"Error {int(self)}"


class MQTTMessage:
    def __init__(self, topic, payload, qos=0, retain=False):
        self.topic = topic
        self.payload = payload
        self.qos = qos
        self.retain = retain
        self.mid = 0


class MQTTMessageInfo:
    def __init__(self, mid, rc=MQTT_ERR_SUCCESS):
        self.mid = mid
        self.rc = rc

    def wait_for_publish(self, timeout=None):
        return None

    def is_published(self):
        return self.rc == MQTT_ERR_SUCCESS


def topic_matches_sub(sub, topic):
    """paho's own helper: does `topic` match the filter `sub` (+ one level, # the rest)?"""
    if topic.startswith("$") and sub[:1] in ("+", "#"):
        return False
    s = sub.split("/")
    t = topic.split("/")
    for i, level in enumerate(s):
        if level == "#":
            return True
        if i >= len(t) or (level != "+" and level != t[i]):
            return False
    return len(s) == len(t)


class _Broker:
    """The in-process broker: subscriptions by client, retained messages by topic."""

    def __init__(self):
        self.clients = []
        self.retained = {}

    def publish(self, message):
        if message.retain:
            if message.payload:
                self.retained[message.topic] = message
            else:
                self.retained.pop(message.topic, None)  # an empty retained payload clears it
        for client in list(self.clients):
            # One copy per client, at the highest QoS among its matching filters (as Mosquitto).
            qos = [q for f, q in client._subscriptions.items() if topic_matches_sub(f, message.topic)]
            if qos:
                client._receive(MQTTMessage(message.topic, message.payload, min(message.qos, max(qos)), False))


_BROKER = _Broker()


class Client:
    def __init__(self, callback_api_version=CallbackAPIVersion.VERSION2, client_id="", clean_session=None, userdata=None, protocol=4, transport="tcp", **kwargs):
        if callback_api_version is not CallbackAPIVersion.VERSION2:
            raise ValueError("this stand-in speaks paho 2.x callbacks only: use CallbackAPIVersion.VERSION2")
        self._client_id = client_id
        self._userdata = userdata
        self._subscriptions = {}
        self._connected = False
        self._pending = []
        self._mid = 0
        self._will = None
        self.on_connect = None
        self.on_message = None
        self.on_disconnect = None
        self.on_subscribe = None
        self.on_publish = None

    def _next_mid(self):
        self._mid += 1
        return self._mid

    def user_data_set(self, userdata):
        self._userdata = userdata

    def will_set(self, topic, payload=None, qos=0, retain=False):
        self._will = MQTTMessage(topic, _bytes(payload), qos, retain)

    def username_pw_set(self, username, password=None):
        pass

    def connect(self, host="localhost", port=1883, keepalive=60, **kwargs):
        # A client id another client is connected with makes the broker drop the older one.
        for other in [c for c in _BROKER.clients if c._client_id and c._client_id == self._client_id]:
            other._drop(ReasonCode(142))
        _BROKER.clients.append(self)
        self._connected = True
        self._pending.append(lambda: self.on_connect and self.on_connect(self, self._userdata, {"session present": False}, ReasonCode(0), None))
        return MQTT_ERR_SUCCESS

    def reconnect(self):
        return self.connect()

    def is_connected(self):
        return self._connected

    def subscribe(self, topic, qos=0, **kwargs):
        if not self._connected:
            return (MQTT_ERR_NO_CONN, None)
        topics = topic if isinstance(topic, list) else [(topic, qos)]
        mid = self._next_mid()
        for t, q in topics:
            self._subscriptions[t] = q
            for retained in list(_BROKER.retained.values()):
                if topic_matches_sub(t, retained.topic):
                    self._receive(MQTTMessage(retained.topic, retained.payload, min(retained.qos, q), True))
        if self.on_subscribe:
            self._pending.append(lambda: self.on_subscribe(self, self._userdata, mid, [ReasonCode(q) for _, q in topics], None))
        return (MQTT_ERR_SUCCESS, mid)

    def unsubscribe(self, topic, **kwargs):
        for t in topic if isinstance(topic, list) else [topic]:
            self._subscriptions.pop(t, None)
        return (MQTT_ERR_SUCCESS, self._next_mid())

    def publish(self, topic, payload=None, qos=0, retain=False, properties=None):
        mid = self._next_mid()
        if not self._connected:
            return MQTTMessageInfo(mid, MQTT_ERR_NO_CONN)
        _BROKER.publish(MQTTMessage(topic, _bytes(payload), qos, retain))
        if self.on_publish:
            self._pending.append(lambda: self.on_publish(self, self._userdata, mid, ReasonCode(0), None))
        self._run()
        return MQTTMessageInfo(mid)

    def _receive(self, message):
        self._pending.append(lambda: self.on_message and self.on_message(self, self._userdata, message))
        if self._looping:
            self._run()

    _looping = False

    def _run(self):
        while self._pending:
            self._pending.pop(0)()

    # The network loop: here it only runs the callbacks waiting for this client.
    def loop_start(self):
        self._looping = True
        self._run()
        return MQTT_ERR_SUCCESS

    def loop_stop(self):
        self._looping = False
        return MQTT_ERR_SUCCESS

    def loop(self, timeout=1.0):
        self._run()
        return MQTT_ERR_SUCCESS

    def loop_forever(self, timeout=1.0, retry_first_connection=False):
        self._looping = True
        self._run()
        return MQTT_ERR_SUCCESS

    def _drop(self, reason):
        if self in _BROKER.clients:
            _BROKER.clients.remove(self)
        self._connected = False
        if self._will is not None:
            _BROKER.publish(self._will)  # an unexpected loss publishes the last will
        if self.on_disconnect:
            self.on_disconnect(self, self._userdata, {}, reason, None)

    def disconnect(self, reasoncode=None, properties=None):
        self._will = None  # a clean disconnect does not
        self._drop(ReasonCode(0))
        return MQTT_ERR_SUCCESS


def _bytes(payload):
    if payload is None:
        return b""
    if isinstance(payload, (bytes, bytearray)):
        return bytes(payload)
    if isinstance(payload, str):
        return payload.encode()
    return str(payload).encode()

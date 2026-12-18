# ESPA-06 – Two boards without a router: ESP-NOW (Arduino-ESP32)

The Arduino-ESP32 version of the firmlab-espnow block (lab IOT-09): each board takes a made-up,
locally administered MAC (02:00:00:00:00:01 or :02, by `NODE_ID`), stays on Wi-Fi channel 1
without joining any network, pairs with the other board and with the broadcast address, and sends
it a counter every second (a broadcast every fifth). It prints the send callback's status and
what it receives. Build it twice, with `-DNODE_ID=1` and `-DNODE_ID=2`. Compile only: no course
emulator has the ESP32's radio; the browser's IoT network simulates the link.

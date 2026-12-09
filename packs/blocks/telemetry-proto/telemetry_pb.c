/*
 * telemetry_pb.c: ver telemetry_pb.h. Bloque telemetry-proto (FirmLab, Etapa 16).
 * Adaptado de Nebula Edge (autor: Gabriel Díaz Carrasco), con permiso del dueño del repositorio.
 */
#include <string.h>
#include "telemetry_pb.h"

/* Un escritor: el buffer, cuánto cabe y cuánto va. Si algo no cabe, `ok` queda en false. */
typedef struct {
    uint8_t *buf;
    size_t cap;
    size_t len;
    bool ok;
} writer_t;

static void put_byte(writer_t *w, uint8_t b) {
    if (w->len < w->cap) {
        w->buf[w->len++] = b;
    } else {
        w->ok = false;
    }
}

static void put_varint(writer_t *w, uint64_t v) {
    while (v >= 0x80) {
        put_byte(w, (uint8_t)(v | 0x80));   /* 7 bits y "sigue" */
        v >>= 7;
    }
    put_byte(w, (uint8_t)v);
}

static void put_key(writer_t *w, uint32_t field, uint8_t wire_type) {
    put_varint(w, (uint64_t)field << 3 | wire_type);
}

static void put_uint32(writer_t *w, uint32_t field, uint32_t v) {
    if (v == 0) return;            /* proto3: el valor por defecto no se escribe */
    put_key(w, field, 0);
    put_varint(w, v);
}

static void put_bool(writer_t *w, uint32_t field, bool v) {
    if (!v) return;
    put_key(w, field, 0);
    put_byte(w, 1);
}

static void put_float(writer_t *w, uint32_t field, float v) {
    if (v == 0.0f) return;
    uint32_t bits;
    memcpy(&bits, &v, sizeof bits);  /* los bits del float, IEEE 754 */
    put_key(w, field, 5);
    for (int i = 0; i < 4; i++) put_byte(w, (uint8_t)(bits >> (8 * i)));   /* little-endian */
}

static void put_fixed64(writer_t *w, uint32_t field, uint64_t v) {
    if (v == 0) return;
    put_key(w, field, 1);
    for (int i = 0; i < 8; i++) put_byte(w, (uint8_t)(v >> (8 * i)));
}

static void put_string(writer_t *w, uint32_t field, const char *s) {
    size_t n = strlen(s);
    if (n == 0) return;
    put_key(w, field, 2);
    put_varint(w, n);
    for (size_t i = 0; i < n; i++) put_byte(w, (uint8_t)s[i]);
}

size_t telemetry_encode(const telemetry_t *m, uint8_t *buf, size_t cap) {
    writer_t w = {buf, cap, 0, true};
    put_byte(&w, PACKET_TYPE_TELEMETRY);
    put_string(&w, 1, m->node);
    put_uint32(&w, 2, m->seq);
    put_float(&w, 3, m->temperature_c);
    put_float(&w, 4, m->humidity_pct);
    put_float(&w, 5, m->pressure_hpa);
    put_float(&w, 6, m->acc_x_g);
    put_float(&w, 7, m->acc_y_g);
    put_float(&w, 8, m->acc_z_g);
    put_uint32(&w, 9, m->config_version);
    put_fixed64(&w, 15, m->time_sent_us);   /* el último: ver telemetry_stamp_time() */
    return w.ok ? w.len : 0;
}

size_t telemetry_config_ack_encode(const telemetry_config_ack_t *m, uint8_t *buf, size_t cap) {
    writer_t w = {buf, cap, 0, true};
    put_byte(&w, PACKET_TYPE_CONFIG_ACK);
    put_string(&w, 1, m->node);
    put_uint32(&w, 2, m->version);
    put_bool(&w, 3, m->applied);
    return w.ok ? w.len : 0;
}

size_t telemetry_config_encode(const telemetry_config_t *m, uint8_t *buf, size_t cap) {
    writer_t w = {buf, cap, 0, true};
    put_byte(&w, PACKET_TYPE_CONFIG);
    put_uint32(&w, 1, m->version);
    put_uint32(&w, 2, m->protocol);
    put_uint32(&w, 3, m->send_interval_ms);
    put_uint32(&w, 4, m->sleep_s);
    put_uint32(&w, 5, m->window);
    put_string(&w, 6, m->topic);
    return w.ok ? w.len : 0;
}

/* Un lector: dónde va y si encontró algo raro. */
typedef struct {
    const uint8_t *buf;
    size_t len;
    size_t pos;
    bool ok;
} reader_t;

static uint64_t get_varint(reader_t *r) {
    uint64_t v = 0;
    for (int shift = 0; shift < 64; shift += 7) {
        if (r->pos >= r->len) {
            r->ok = false;
            return 0;
        }
        uint8_t b = r->buf[r->pos++];
        v |= (uint64_t)(b & 0x7F) << shift;
        if (!(b & 0x80)) return v;
    }
    r->ok = false;
    return 0;
}

static void skip(reader_t *r, uint8_t wire_type) {
    switch (wire_type) {
        case 0: get_varint(r); break;
        case 1: r->pos += 8; break;
        case 2: r->pos += (size_t)get_varint(r); break;
        case 5: r->pos += 4; break;
        default: r->ok = false; break;
    }
    if (r->pos > r->len) r->ok = false;
}

bool telemetry_config_decode(const uint8_t *buf, size_t len, telemetry_config_t *out) {
    if (len < 1 || buf[0] != PACKET_TYPE_CONFIG) return false;
    memset(out, 0, sizeof *out);   /* lo que no viene vale cero (proto3) */
    reader_t r = {buf, len, 1, true};
    while (r.ok && r.pos < r.len) {
        uint64_t key = get_varint(&r);
        uint32_t field = (uint32_t)(key >> 3);
        uint8_t type = (uint8_t)(key & 7);
        if (field >= 1 && field <= 5 && type == 0) {
            uint32_t v = (uint32_t)get_varint(&r);
            if (field == 1) out->version = v;
            if (field == 2) out->protocol = v;
            if (field == 3) out->send_interval_ms = v;
            if (field == 4) out->sleep_s = v;
            if (field == 5) out->window = v;
        } else if (field == 6 && type == 2) {
            size_t n = (size_t)get_varint(&r);
            if (!r.ok || r.pos + n > r.len || n >= sizeof out->topic) return false;
            memcpy(out->topic, r.buf + r.pos, n);
            out->topic[n] = '\0';
            r.pos += n;
        } else {
            skip(&r, type);
        }
    }
    return r.ok;
}

void telemetry_stamp_time(uint8_t *buf, size_t len, uint64_t time_sent_us) {
    if (len < 8) return;
    for (int i = 0; i < 8; i++) buf[len - 8 + i] = (uint8_t)(time_sent_us >> (8 * i));
}

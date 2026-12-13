/* driver/i2c_master.h de la capa de compatibilidad (Etapa 17.5): solo los tipos que nombra
 * firmlab_i2c.h. El bus real lo implementa firmlab_wasm.c con los modelos de sim-core. */
#ifndef FIRMLAB_WASM_I2C_MASTER_H
#define FIRMLAB_WASM_I2C_MASTER_H

typedef struct firmlab_wasm_i2c_bus *i2c_master_bus_handle_t;
typedef struct firmlab_wasm_i2c_dev *i2c_master_dev_handle_t;

#endif

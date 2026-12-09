# Bloque firmlab-ble-config como componente de ESP-IDF. Necesita CONFIG_BT_ENABLED y
# CONFIG_BT_NIMBLE_ENABLED en el sdkconfig (idf.py menuconfig → Component config → Bluetooth).
idf_component_register(SRCS "firmlab_ble_config.c"
                       INCLUDE_DIRS "include"
                       REQUIRES bt)

# Sensor IDS Snort y Stack ELK Opcional (100% Local)

Directorio de monitoreo de red para la estación `RED-SOC-01` en la red aislada `192.168.56.0/24`. Permite capturar tráfico en la interfaz puente/espejo del hipervisor (`virbr0` o equivalente) y generar alertas locales sin dependencias cloud.

## Reglas incluidas (`snort/local.rules`)

| SID | Propósito defensivo | Referencia |
| --- | --- | --- |
| `1000001` | Patrones de inyección SQL hacia `/api/pacientes` (`' OR`, `UNION SELECT`, `--`) | MITRE ATT&CK T1190 |
| `1000002` | Sondeo/enumeración anómala sobre `/api/pacientes/<id>` (`>= 5` req / `10s`) | MITRE ATT&CK T1005 |
| `1000003` | Detección defensiva de tráfico SMBv1 anómalo en TCP/445 (patrón de sonda MS17-010) | MITRE ATT&CK T1210 |
| `1000004` | Tráfico HTTP sin cifrar hacia endpoints clínicos `/api/pacientes` o `/api/auth/` | Política TLS (C04) |

## Preparación

```bash
cd soc-defensa/snort-elk
cp .env.example .env
mkdir -p logs clinica-logs
# Ajustar MONITOR_INTERFACE en .env (ej. virbr0, vboxnet0 o eth1)
```

## 1. Validar sintaxis de `snort.conf` y `local.rules` (`snort -T`)

Con Snort instalado localmente:
```bash
snort -T -c ./snort/snort.conf
```

O mediante el contenedor de Docker:
```bash
docker compose run --rm snort snort -T -c /etc/snort/snort.conf
```

## 2. Levantar únicamente el sensor Snort (modo ligero)

```bash
docker compose up -d snort
docker compose logs -f snort
```

## 3. Levantar Snort + ELK (Elasticsearch, Kibana y Filebeat con límites de memoria)

```bash
docker compose --profile elk up -d
```

- Kibana local: `http://127.0.0.1:5601`
- Índice ingerido por Filebeat: `clinica-soc-*` (alertas de `./logs/alert_fast.log` y logs exportados en `./clinica-logs/*.log`).

## 4. Verificar alertas en consola (evidencia `07_alerta_soc.png`)

```bash
tail -f ./logs/alert_fast.log
```

## 5. Detener servicios

```bash
docker compose --profile elk down
```

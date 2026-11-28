# Aegis Clinical SOC — Sensor Dual (Snort IDS + Sensor L7 Post-TLS + ELK Opcional)

Directorio de monitoreo de red para la estación `RED-SOC-01` en la red aislada `192.168.56.0/24`. Implementa **defensa en profundidad** frente al tráfico cifrado TLS 1.2+ sin necesidad de descifrado MITM en el sensor de red:

- **Capa de Red (Snort IDS):** Inspecciona tráfico SMBv1/MS17-010 (TCP 445), HTTP legado sin cifrar hacia `v1-baseline` y ráfagas anómalas de conexiones/escaneo sobre TCP/443 (`SID 1000001`–`1000005`).
- **Capa de Aplicación Post-TLS (`api-clinica/v2-hardened/src/middleware/securityTelemetry.js`):** Inspecciona las peticiones ya descifradas tras IIS/TLS y escribe eventos estructurados en JSON Lines (`logs/v2_security_events.jsonl`) ante intentos SQLi e IDOR `401`/`403`.
- **Ingesta unificada (Filebeat → ELK opcional):** Recolecta simultáneamente `alert_fast.log` (Snort), `v2_security_events.jsonl` (Sensor L7 Post-TLS) y los logs de respuesta (`incidente.log`, `honeytoken_d3fend.log`).

## Reglas incluidas (`snort/local.rules`)

| SID | Propósito defensivo | Referencia |
| --- | --- | --- |
| `1000001` | Patrones de inyección SQL hacia `/api/pacientes` (`' OR`, `UNION SELECT`, `--`) en tráfico HTTP | MITRE ATT&CK T1190 |
| `1000002` | Sondeo/enumeración anómala sobre `/api/pacientes/<id>` (`>= 5` req / `10s`) en tráfico HTTP | MITRE ATT&CK T1005 |
| `1000003` | Detección defensiva de tráfico SMBv1 anómalo en TCP/445 (patrón de sonda MS17-010) | MITRE ATT&CK T1210 |
| `1000004` | Tráfico HTTP sin cifrar hacia endpoints clínicos `/api/pacientes` o `/api/auth/` | Política TLS (C04) |
| `1000005` | Ráfagas anómalas de conexiones/escaneo TCP SYN sobre HTTPS (`TCP/443`, `>= 15` / `10s`) | MITRE ATT&CK T1595 |

## Preparación

```bash
cd soc-defensa/snort-elk
cp .env.example .env
mkdir -p logs clinica-logs api-logs
# Ajustar MONITOR_INTERFACE en .env (ej. virbr0, vboxnet0 o eth1)
# Copiar o enlazar v2_security_events.jsonl dentro de ./api-logs/ para ingesta en ELK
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
- Índice ingerido por Filebeat: `aegis-clinical-soc-*` (alertas de `./logs/alert_fast.log`, telemetría L7 post-TLS `./api-logs/v2_security_events.jsonl` y logs `./clinica-logs/*.log`).

## 4. Verificar alertas en consola (evidencia `07_alerta_soc.png`)

```bash
tail -f ./logs/alert_fast.log
```

## 5. Detener servicios

```bash
docker compose --profile elk down
```

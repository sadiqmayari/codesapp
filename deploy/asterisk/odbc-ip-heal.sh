#!/bin/sh
# Self-heal the Asterisk ODBC DSN when the codesapp-mysql container's bridge IP
# changes (a host reboot or mysql recreate can reassign it). Asterisk runs
# network_mode:host, so it cannot resolve codesapp-mysql by Docker DNS and the
# DSN must carry the literal IP — this keeps it current without downtime.
# Installed as a root cron (*/2). See memory project_whatsapp_calling_sip.
#
# 2026-12-12 fix (calls were dead 4–12 Dec):
#  - only accept a real IPv4 address (while mysql boots, `docker inspect` says
#    "invalid IP", which used to be written into the DSN);
#  - rewrite the file IN PLACE (same inode). odbc.ini is a single-file bind
#    mount: `sed -i` swaps the inode, so the running container kept the old
#    (broken) copy forever;
#  - if the container still sees a different Server than the host file, restart it.
INI=/docker/codesapp/asterisk/config/odbc.ini
IP=$(docker inspect -f '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}' codesapp-mysql 2>/dev/null | tr -d '[:space:]')
echo "$IP" | grep -Eq '^([0-9]{1,3}\.){3}[0-9]{1,3}$' || exit 0
CUR=$(grep -E '^[[:space:]]*Server[[:space:]]*=' "$INI" 2>/dev/null | head -1 | sed 's/.*=[[:space:]]*//' | tr -d '[:space:]')
if [ "$IP" != "$CUR" ]; then
  TMP=$(mktemp)
  sed "s/^\([[:space:]]*Server[[:space:]]*=[[:space:]]*\).*/\1$IP/" "$INI" > "$TMP" && cat "$TMP" > "$INI"
  rm -f "$TMP"
  docker exec codesapp-asterisk asterisk -rx "module reload res_odbc.so" >/dev/null 2>&1
  docker exec codesapp-asterisk asterisk -rx "module reload res_config_odbc.so" >/dev/null 2>&1
  logger -t codesapp-odbc-heal "ODBC DSN Server updated ${CUR:-none} -> $IP" 2>/dev/null || true
fi
# The container must see the same file the host has (stale bind-mount copy).
INSIDE=$(docker exec codesapp-asterisk sh -c "grep -E '^[[:space:]]*Server[[:space:]]*=' /etc/odbc.ini | head -1" 2>/dev/null | sed 's/.*=[[:space:]]*//' | tr -d '[:space:]')
if [ -n "$INSIDE" ] && [ "$INSIDE" != "$IP" ]; then
  docker restart codesapp-asterisk >/dev/null 2>&1
  logger -t codesapp-odbc-heal "asterisk saw Server=$INSIDE, host has $IP — container restarted" 2>/dev/null || true
fi
exit 0

# La consola ejecuta este script en el servidor, por SSH. Imprime una línea JSON por segundo.
CG=/sys/fs/cgroup
while :; do
    if [ "$(cat $CG/memory.max 2>/dev/null || echo max)" != max ]; then
        # Servidor simulado: los límites y el consumo son los del contenedor
        cpu=$(awk '$1 == "usage_usec" { print $2 }' $CG/cpu.stat)
        cpus=$(awk '{ print $1 / $2 }' $CG/cpu.max)
        max=$(cat $CG/memory.max)
        mem=$(( $(cat $CG/memory.current) - $(awk '$1 == "inactive_file" { print $2 }' $CG/memory.stat) ))
    else
        # Instancia EC2 real: los de toda la máquina
        cpu=$(awk '/^cpu / { print ($2 + $3 + $4 + $7 + $8 + $9) * 10000 }' /proc/stat)
        cpus=$(nproc)
        max=$(awk '$1 == "MemTotal:" { print $2 * 1024 }' /proc/meminfo)
        mem=$(awk '$1 == "MemTotal:" { t = $2 } $1 == "MemAvailable:" { print (t - $2) * 1024 }' /proc/meminfo)
    fi
    puerto=$(grep -oE '127\.0\.0\.1:[0-9]+' /etc/nginx/default.d/inventario.conf | cut -d: -f2)
    # La API de Docker responde lo mismo que "docker ps -a" y consume mucho menos.
    # Durante un despliegue puede tardar: con menos espera parecería que no hay ninguna versión
    apps=$(curl -s --max-time 5 --unix-socket /var/run/docker.sock -G http://localhost/containers/json \
        -d all=true --data-urlencode 'filters={"name":["inventario-express-"]}')
    printf '{"ms":%s,"cpuUs":%s,"cpus":%s,"mem":%s,"memMax":%s,"puerto":%s,"apps":%s}\n' \
        "$(date +%s%3N)" "$cpu" "$cpus" "$mem" "$max" "${puerto:-0}" "${apps:-[]}"
    sleep 1
done

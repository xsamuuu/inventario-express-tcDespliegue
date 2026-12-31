#!/bin/bash
# Solo para la simulación. Moto imita la API de AWS, pero no enciende máquinas.
# Este script toma de la API lo que AWS le entregaría a la instancia (el user-data y la
# clave pública) y lo deja donde lo lee el contenedor "servidor" al arrancar.
set -euo pipefail

ID=$(aws ec2 describe-instances \
    --filters Name=tag:Name,Values=inventario-express Name=instance-state-name,Values=running \
    --query 'Reservations[0].Instances[0].InstanceId' --output text)

aws ec2 describe-instance-attribute --instance-id "$ID" --attribute userData \
    --query UserData.Value --output text | base64 -d > /arranque/user-data.sh
cp "$DIR_CLAVES/clave-ec2.pub" /arranque/authorized_keys

echo "Arranque de $ID entregado al servidor simulado"

#!/bin/bash
# Elimina todo lo que creó crear-ec2.sh, para que no quede nada generando costos en AWS.
set -euo pipefail
export AWS_PAGER=""
NOMBRE=inventario-express

IDS=$(aws ec2 describe-instances \
    --filters "Name=tag:Name,Values=$NOMBRE" Name=instance-state-name,Values=pending,running,stopping,stopped \
    --query 'Reservations[].Instances[].InstanceId' --output text)

for ID in $IDS; do
    # La IP elástica se cobra aunque la instancia esté apagada: hay que liberarla
    for ASIGNACION in $(aws ec2 describe-addresses --filters "Name=instance-id,Values=$ID" \
            --query 'Addresses[].AllocationId' --output text); do
        ASOCIACION=$(aws ec2 describe-addresses --allocation-ids "$ASIGNACION" \
            --query 'Addresses[0].AssociationId' --output text)
        aws ec2 disassociate-address --association-id "$ASOCIACION"
        aws ec2 release-address --allocation-id "$ASIGNACION"
        echo "IP elástica liberada: $ASIGNACION"
    done
    aws ec2 terminate-instances --instance-ids "$ID" >/dev/null
    aws ec2 wait instance-terminated --instance-ids "$ID"
    echo "Instancia terminada: $ID"
done

for SG in $(aws ec2 describe-security-groups --filters "Name=group-name,Values=$NOMBRE-sg" \
        --query 'SecurityGroups[].GroupId' --output text); do
    aws ec2 delete-security-group --group-id "$SG" >/dev/null
    echo "Grupo de seguridad eliminado: $SG"
done

aws ec2 delete-key-pair --key-name "$NOMBRE" >/dev/null
echo "Par de claves eliminado: $NOMBRE"

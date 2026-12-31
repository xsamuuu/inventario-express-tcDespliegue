#!/bin/bash
# Crea y configura la instancia EC2 de Inventario Express con el AWS CLI.
#
#   En AWS real (por ejemplo, desde AWS CloudShell):
#       IP_SSH=<tu IP pública>/32 bash crear-ec2.sh
#   En la simulación local lo ejecuta docker compose, con AWS_ENDPOINT_URL apuntando a Moto.
#
# Se puede ejecutar varias veces: reutiliza lo que ya exista en lugar de duplicarlo.
set -euo pipefail
cd "$(dirname "$0")"
export AWS_PAGER=""

NOMBRE=inventario-express
TIPO=${TIPO:-t3.micro}
CLAVES=${DIR_CLAVES:-$HOME}
: "${IP_SSH:?Indica desde qué IP se permite SSH, por ejemplo: IP_SSH=1.2.3.4/32}"

paso() { printf '\n== %s\n' "$*"; }
# Muestra el comando y luego lo ejecuta
aws_ver() { printf '$ aws %s\n' "$*"; aws "$@"; }

if [ -n "${AWS_ENDPOINT_URL:-}" ]; then
    echo "### SIMULACIÓN: la API de AWS la responde Moto en $AWS_ENDPOINT_URL. No se crea nada en AWS. ###"
fi

paso "1. Cuenta con la que se trabaja"
aws_ver sts get-caller-identity --output table

paso "2. Par de claves SSH"
if [ ! -f "$CLAVES/clave-ec2" ]; then
    ssh-keygen -q -t ed25519 -N "" -C "$NOMBRE" -f "$CLAVES/clave-ec2"
fi
if ! aws ec2 describe-key-pairs --key-names "$NOMBRE" >/dev/null 2>&1; then
    aws_ver ec2 import-key-pair --key-name "$NOMBRE" \
        --public-key-material "fileb://$CLAVES/clave-ec2.pub" --output table
fi
echo "Clave privada en $CLAVES/clave-ec2 (no se sube al repositorio)"

paso "3. Grupo de seguridad: HTTP para todos, SSH solo desde $IP_SSH"
VPC=$(aws ec2 describe-vpcs --filters Name=is-default,Values=true --query 'Vpcs[0].VpcId' --output text)
SG=$(aws ec2 describe-security-groups --filters "Name=group-name,Values=$NOMBRE-sg" "Name=vpc-id,Values=$VPC" \
    --query 'SecurityGroups[0].GroupId' --output text)
if [ "$SG" = "None" ]; then
    SG=$(aws ec2 create-security-group --group-name "$NOMBRE-sg" --vpc-id "$VPC" \
        --description "Inventario Express: HTTP publico y SSH restringido" --query GroupId --output text)
    aws ec2 authorize-security-group-ingress --group-id "$SG" --ip-permissions \
        "IpProtocol=tcp,FromPort=80,ToPort=80,IpRanges=[{CidrIp=0.0.0.0/0,Description=HTTP}]" \
        "IpProtocol=tcp,FromPort=22,ToPort=22,IpRanges=[{CidrIp=$IP_SSH,Description=SSH de Jenkins}]" >/dev/null
fi
aws_ver ec2 describe-security-groups --group-ids "$SG" --output table \
    --query 'SecurityGroups[0].IpPermissions[].{Puerto:FromPort,Protocolo:IpProtocol,Origen:IpRanges[0].CidrIp,Uso:IpRanges[0].Description}'

paso "4. Instancia EC2 ($TIPO, Amazon Linux 2023)"
buscar_instancia() {
    aws ec2 describe-instances \
        --filters "Name=tag:Name,Values=$NOMBRE" Name=instance-state-name,Values=pending,running \
        --query 'Reservations[0].Instances[0].InstanceId' --output text
}
ID=$(buscar_instancia)
if [ "$ID" = "None" ]; then
    AMI=$(aws_ver ssm get-parameter --query Parameter.Value --output text \
        --name /aws/service/ami-amazon-linux-latest/al2023-ami-kernel-default-x86_64 | tee /dev/stderr | tail -1)
    ID=$(aws_ver ec2 run-instances \
        --image-id "$AMI" \
        --instance-type "$TIPO" \
        --key-name "$NOMBRE" \
        --security-group-ids "$SG" \
        --user-data file://user-data.sh \
        --metadata-options HttpTokens=required \
        --credit-specification CpuCredits=standard \
        --tag-specifications "ResourceType=instance,Tags=[{Key=Name,Value=$NOMBRE}]" \
        --query 'Instances[0].InstanceId' --output text | tee /dev/stderr | tail -1)
fi
aws_ver ec2 wait instance-running --instance-ids "$ID"

paso "5. IP elástica, para que la dirección no cambie al reiniciar"
IP=$(aws ec2 describe-addresses --filters "Name=instance-id,Values=$ID" --query 'Addresses[0].PublicIp' --output text)
if [ "$IP" = "None" ]; then
    ASIGNACION=$(aws ec2 allocate-address --domain vpc --query AllocationId --output text)
    aws_ver ec2 associate-address --instance-id "$ID" --allocation-id "$ASIGNACION" --output table
fi

paso "Resultado"
aws_ver ec2 describe-instances --instance-ids "$ID" --output table \
    --query 'Reservations[0].Instances[0].{Id:InstanceId,Tipo:InstanceType,Estado:State.Name,AMI:ImageId,Clave:KeyName,IP:PublicIpAddress}'

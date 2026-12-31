# Contenedor que hace de instancia EC2 en la simulación local.
# Usa el mismo sistema operativo que la AMI elegida (Amazon Linux 2023), con systemd
# como proceso 1, servidor SSH y el usuario ec2-user, igual que una instancia real.
# Docker y Nginx NO se instalan aquí: los instala aws/user-data.sh en el primer arranque.
FROM amazonlinux:2023

RUN dnf install -y --setopt=install_weak_deps=False \
        systemd openssh-server openssh-clients sudo procps-ng iproute hostname \
        tar gzip awscli-2 && \
    dnf clean all && \
    rm -rf /var/cache/dnf

RUN useradd -m -s /bin/bash ec2-user && \
    echo 'ec2-user ALL=(ALL) NOPASSWD:ALL' > /etc/sudoers.d/90-ec2-user && \
    chmod 440 /etc/sudoers.d/90-ec2-user

COPY primer-arranque.sh /usr/local/sbin/primer-arranque.sh
COPY primer-arranque.service /etc/systemd/system/primer-arranque.service
COPY entregar-arranque.sh /usr/local/bin/entregar-arranque.sh

# Servicios que no tienen sentido dentro de un contenedor
RUN chmod 755 /usr/local/sbin/primer-arranque.sh /usr/local/bin/entregar-arranque.sh && \
    systemctl enable sshd primer-arranque && \
    systemctl mask getty@tty1.service console-getty.service systemd-udevd.service \
        systemd-networkd.service systemd-resolved.service systemd-homed.service

ENV container=docker
STOPSIGNAL SIGRTMIN+3
CMD ["/usr/sbin/init"]

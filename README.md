# Inventario Express

Aplicación web de inventario (simulada) usada para el caso de estudio de CI/CD y su despliegue
automático en un servidor EC2.

> **La instancia EC2 está simulada.** Por presupuesto no se usó una cuenta de AWS: la API de AWS la
> responde [Moto](https://github.com/getmoto/moto) y el servidor es un contenedor Amazon Linux 2023.
> El pipeline, el acceso por SSH y el despliegue sí se ejecutan de verdad. Los scripts están preparados
> para una instancia real (ver más abajo), aunque todavía no se han probado en una cuenta de AWS.

- **Universidad:** Universidad Técnica de Manabí
- **Materia:** Técnicas de Despliegue
- **Integrantes:** Samuel Vladimir Moscoso Avellán · Víctor Hugo Soplín Ramos

![Página principal de Inventario Express, con una caja por unidad en existencia](docs/aplicacion.png)

## Tecnologías
Node.js 20 + Express · Jest + Supertest · ESLint · Docker · Jenkins · AWS CLI · Nginx · Moto

## Endpoints
| Método | Ruta | Descripción |
|---|---|---|
| GET | `/` | Página principal: existencias, productos por reponer y aviso cuando hay una versión nueva |
| GET | `/health` | `{"status":"ok","message":"Sistema de inventario activo"}` |
| GET | `/products` | Listado de productos |
| GET | `/products/:id` | Un producto (404 si no existe) |
| GET | `/version` | Versión y número de build desplegado |

## Uso local
```bash
npm install
npm run lint     # análisis estático
npm test         # pruebas automatizadas
npm run build    # genera dist/ y build-info.json
npm start        # http://localhost:3000
```

## Docker
```bash
docker build -t inventario-express:1.0.0 .
docker run -d --name inventario-test -p 8081:3000 inventario-express:1.0.0
curl http://localhost:8081/health
```

## Arquitectura
![Diagrama: del push al repositorio hasta la aplicación en el servidor](docs/arquitectura.png)

El borde punteado marca lo que sustituye a AWS en la simulación.

## Pipeline (Jenkinsfile)
Jenkins revisa la rama `main` de este repositorio cada minuto y, si hay un commit nuevo, ejecuta:

1. Validación del código → 2. Dependencias → 3. Lint → 4. Pruebas → 5. Construcción →
6. Imagen Docker → 7. Despliegue en el servidor EC2 por SSH → 8. Verificación por HTTP.

Si falla una etapa, las siguientes no se ejecutan. En el servidor, `infra/desplegar.sh` hace un
despliegue azul/verde: arranca la versión nueva en un puerto libre y Nginx pasa a apuntar a ella solo si
responde en `/health`. Si no responde, se descarta y sigue en línea la anterior, sin interrupciones.

## Levantar el entorno simulado
Requiere Docker Desktop.
```bash
git clone https://github.com/xsamuuu/inventario-express-tcDespliegue.git
cd inventario-express-tcDespliegue/infra
cp .env.example .env            # definir la clave del admin de Jenkins
docker compose up -d --build
```
| Qué | Dónde |
|---|---|
| Aplicación (puerto 80 del servidor) | http://localhost:8082 |
| Consola del servidor | http://localhost:8083 |
| Jenkins | http://localhost:8091 |
| Salida de los comandos `aws ec2 ...` | `docker logs aws-aprovisionar` |
| Entrar al servidor | `docker exec -it -u ec2-user -w /home/ec2-user ec2-simulada bash` |
| Dirección pública temporal | `docker compose --profile publico up -d tunel` y `docker logs tunel-publico` |

`docker compose stop` lo apaga sin perder nada; `docker compose down -v` lo elimina.

### Consola del servidor
Página propia (no es la consola de AWS) que muestra en vivo qué versión está en línea y en qué puerto, las
etapas del último despliegue, los datos de la instancia, las reglas del grupo de seguridad y el consumo de
CPU y memoria. Solo lee: consulta la API de AWS con el SDK oficial, el servidor por SSH y Jenkins por su API.

![Consola durante un despliegue: la versión nueva se prueba en un puerto y la anterior sigue en línea en el otro](docs/consola.png)

## Desplegar en una instancia EC2 real
Los mismos scripts, sin el simulador:

1. En AWS CloudShell, clonar el repositorio y ejecutar, con la IP pública de la computadora donde corre Jenkins:
   ```bash
   cd inventario-express-tcDespliegue/infra/aws
   IP_SSH=<tu IP>/32 bash crear-ec2.sh
   ```
2. Descargar de CloudShell el archivo `clave-ec2` y guardarlo en `infra/claves-aws/clave-ec2`.
3. En `infra/.env`, definir `EC2_HOST=<IP elástica>` y `EC2_CLAVES=./claves-aws`.
4. Levantar solo Jenkins: `docker compose up -d --build --no-deps jenkins`.
   La consola queda para la simulación, porque consulta la API de Moto.
5. Al terminar, ejecutar `bash eliminar-ec2.sh` en CloudShell para que nada siga generando costos.

## Estructura
```
inventario-express-tcDespliegue/
├── src/                  # app.js, server.js, products.js y la página web en public/
├── tests/                # app.test.js
├── scripts/              # build.js
├── docs/                 # diagrama y capturas de este README
├── jenkins/              # imagen de Jenkins con Node.js, Docker CLI y el job ya creado
├── infra/
│   ├── docker-compose.yml    # simulador de AWS, servidor, Jenkins, consola y túnel
│   ├── desplegar.sh          # prueba y publica la versión nueva (se ejecuta en el servidor)
│   ├── aws/                  # crear-ec2.sh, user-data.sh, eliminar-ec2.sh
│   ├── consola/              # página que muestra el servidor y los despliegues en vivo
│   └── servidor-simulado/    # contenedor que hace de instancia EC2
├── Dockerfile
├── Jenkinsfile
├── .gitlab-ci.yml        # alternativa de la primera entrega (sin despliegue en EC2)
└── README.md
```

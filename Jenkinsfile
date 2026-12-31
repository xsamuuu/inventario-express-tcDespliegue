pipeline {
    agent any

    // Revisa el repositorio cada minuto. Si hay un commit nuevo, el pipeline arranca solo.
    triggers {
        pollSCM('* * * * *')
    }

    environment {
        APP_NAME = 'inventario-express'
        // Nombre propio: así no toca las imágenes que dejó en este Docker el pipeline de la Tarea 1
        IMAGE_NAME = 'inventario-express-ec2'
        // EC2_HOST y EC2_USER llegan desde infra/docker-compose.yml:
        // el servidor simulado o la IP pública de una instancia EC2 real.
    }

    options {
        timestamps()
        disableConcurrentBuilds()
        buildDiscarder(logRotator(numToKeepStr: '10'))
    }

    stages {
        stage('1. Validación del código') {
            steps {
                echo 'Verificando estructura del repositorio y sintaxis...'
                sh 'test -f package.json && test -f Dockerfile && test -d src && test -d tests'
                sh 'node --version && npm --version'
                sh 'node --check src/app.js && node --check src/server.js'
                script {
                    env.APP_VERSION = sh(script: "node -p \"require('./package.json').version\"", returnStdout: true).trim()
                    env.IMAGE_TAG = "${env.IMAGE_NAME}:${env.APP_VERSION}-${env.BUILD_NUMBER}"
                }
            }
        }

        stage('2. Instalación de dependencias') {
            steps {
                sh 'npm ci'
            }
        }

        stage('3. Análisis estático (lint)') {
            steps {
                sh 'npm run lint'
            }
        }

        stage('4. Ejecución de pruebas') {
            steps {
                sh 'npm test'
            }
        }

        stage('5. Construcción del proyecto') {
            steps {
                sh 'npm run build'
                archiveArtifacts artifacts: 'dist/build-info.json', fingerprint: true
            }
        }

        stage('6. Construcción de imagen Docker') {
            steps {
                sh 'docker build --build-arg APP_VERSION=$APP_VERSION --build-arg BUILD_NUMBER=$BUILD_NUMBER -t $IMAGE_TAG .'
                sh 'docker images $IMAGE_TAG'
            }
        }

        stage('7. Despliegue en el servidor EC2') {
            steps {
                echo "Desplegando ${IMAGE_TAG} en ${EC2_USER}@${EC2_HOST}"
                withCredentials([sshUserPrivateKey(credentialsId: 'ec2-ssh', keyFileVariable: 'CLAVE')]) {
                    sh '''#!/bin/bash
                        set -euo pipefail
                        OPCIONES="-i $CLAVE -o StrictHostKeyChecking=accept-new -o ConnectTimeout=10"
                        SERVIDOR="$EC2_USER@$EC2_HOST"

                        scp -q $OPCIONES infra/desplegar.sh "$SERVIDOR:/opt/inventario/desplegar.sh"
                        docker save "$IMAGE_TAG" | ssh $OPCIONES "$SERVIDOR" docker load
                        ssh $OPCIONES "$SERVIDOR" bash /opt/inventario/desplegar.sh "$IMAGE_TAG"
                    '''
                }
            }
        }

        stage('8. Verificación por HTTP') {
            steps {
                // Se consulta desde fuera del servidor, por el puerto 80 (Nginx)
                sh 'curl -fsS http://$EC2_HOST/health'
                sh 'curl -fsS http://$EC2_HOST/version | tee version.json'
                sh 'grep -q "\\"build\\":\\"$BUILD_NUMBER\\"" version.json'
            }
        }
    }

    post {
        success {
            echo "PIPELINE EXITOSO - ${IMAGE_TAG} en línea en http://${EC2_HOST}"
        }
        failure {
            echo 'PIPELINE FALLIDO - Revisar en la consola la etapa que falló.'
        }
        always {
            // Las imágenes ya están en el servidor: no hace falta guardarlas también en Jenkins
            sh 'docker rmi $IMAGE_TAG >/dev/null 2>&1 || true'
            echo "Fin de la ejecución del pipeline ${APP_NAME} #${BUILD_NUMBER}"
        }
    }
}

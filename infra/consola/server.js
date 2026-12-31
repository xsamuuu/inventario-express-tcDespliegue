// Consola del entorno: muestra en vivo la instancia, el servidor y los despliegues.
//   API de AWS  -> SDK oficial (en la simulación responde Moto, según AWS_ENDPOINT_URL)
//   Servidor    -> una conexión SSH por la que agente.sh envía una medida por segundo
//   Jenkins     -> su API REST
// Solo lee: no crea, cambia ni despliega nada.
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const express = require('express');
const {
  EC2Client, DescribeInstancesCommand, DescribeInstanceAttributeCommand, DescribeSecurityGroupsCommand
} = require('@aws-sdk/client-ec2');

const { EC2_HOST, EC2_USER, JENKINS_URL, JENKINS_ADMIN_USER, JENKINS_ADMIN_PASSWORD } = process.env;
const JOB = `${JENKINS_URL}/job/inventario-express-pipeline`;
const NOMBRE = 'inventario-express';
const MAX_MUESTRAS = 300; // unos cinco minutos

// ---------------------------------------------------------------- Servidor (SSH)
const servidor = { conectado: false, muestras: [], ranuras: {}, puertoActivo: null, memMax: null, cpus: null };
const app = { ok: false, codigo: null, ms: null, version: null, build: null };
let previa = null;

async function consultarApp() {
  const inicio = performance.now();
  try {
    const r = await fetch(`http://${EC2_HOST}/version`, { signal: AbortSignal.timeout(2000) });
    const datos = r.ok ? await r.json() : {};
    Object.assign(app, { ok: r.ok, codigo: r.status, ms: performance.now() - inicio, version: datos.version, build: datos.build });
  } catch {
    Object.assign(app, { ok: false, codigo: null, ms: null, version: null, build: null });
  }
}

async function recibir(linea) {
  let m;
  try { m = JSON.parse(linea); } catch { return; }
  await consultarApp();
  servidor.conectado = true;
  servidor.puertoActivo = m.puerto;
  servidor.memMax = m.memMax;
  servidor.cpus = m.cpus;
  servidor.ranuras = {};
  for (const { Names, Image, State } of Array.isArray(m.apps) ? m.apps : []) {
    const [, version, build] = Image.match(/:(.+)-(\d+)$/) || [];
    servidor.ranuras[Names[0].split('-').pop()] = { version, build, corre: State === 'running', cayo: State === 'exited' };
  }
  if (previa && m.ms > previa.ms) {
    const cpu = (m.cpuUs - previa.cpuUs) / ((m.ms - previa.ms) * 1000 * m.cpus) * 100;
    servidor.muestras.push({ t: m.ms, cpu: Math.min(100, Math.max(0, cpu)), mem: m.mem, resp: app.ms });
    if (servidor.muestras.length > MAX_MUESTRAS) servidor.muestras.shift();
  }
  previa = m;
}

function conectar() {
  // SSH exige que la clave solo la pueda leer su dueño
  fs.copyFileSync('/claves/clave-ec2', '/tmp/clave');
  fs.chmodSync('/tmp/clave', 0o600);
  const ssh = spawn('ssh', ['-q', '-i', '/tmp/clave', '-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=accept-new',
    '-o', 'ConnectTimeout=5', '-o', 'ServerAliveInterval=5', '-o', 'ServerAliveCountMax=2', `${EC2_USER}@${EC2_HOST}`, 'bash -s']);
  ssh.stdin.on('error', () => {});
  ssh.stdin.end(fs.readFileSync(path.join(__dirname, 'agente.sh')));
  let resto = '';
  ssh.stdout.on('data', (d) => {
    const lineas = (resto + d).split('\n');
    resto = lineas.pop();
    lineas.forEach(recibir);
  });
  ssh.on('close', () => {
    // Sin conexión no se sabe qué hay en línea: es mejor no mostrar datos viejos
    Object.assign(servidor, { conectado: false, ranuras: {}, puertoActivo: null });
    previa = null;
    setTimeout(conectar, 3000);
  });
}

// ---------------------------------------------------------------- API de AWS
const ec2 = new EC2Client({ region: process.env.AWS_DEFAULT_REGION });

async function leerInstancia() {
  const { Reservations = [] } = await ec2.send(new DescribeInstancesCommand({
    Filters: [{ Name: 'tag:Name', Values: [NOMBRE] }, { Name: 'instance-state-name', Values: ['pending', 'running', 'stopping', 'stopped'] }]
  }));
  if (!Reservations.length) return null;
  const i = Reservations[0].Instances[0];
  const [{ SecurityGroups }, { UserData }] = await Promise.all([
    ec2.send(new DescribeSecurityGroupsCommand({ GroupIds: i.SecurityGroups.map((g) => g.GroupId) })),
    ec2.send(new DescribeInstanceAttributeCommand({ InstanceId: i.InstanceId, Attribute: 'userData' }))
  ]);
  return {
    cuenta: Reservations[0].OwnerId,
    id: i.InstanceId, estado: i.State.Name, tipo: i.InstanceType, ami: i.ImageId, arquitectura: i.Architecture,
    ipPublica: i.PublicIpAddress, ipPrivada: i.PrivateIpAddress, vpc: i.VpcId, subred: i.SubnetId,
    zona: i.Placement?.AvailabilityZone, clave: i.KeyName, lanzamiento: i.LaunchTime,
    grupos: SecurityGroups.map((g) => ({
      id: g.GroupId, nombre: g.GroupName, descripcion: g.Description,
      reglas: g.IpPermissions.flatMap((p) => p.IpRanges.map((r) => ({
        puerto: p.FromPort, protocolo: p.IpProtocol, origen: r.CidrIp, uso: r.Description
      })))
    })),
    userData: UserData?.Value ? Buffer.from(UserData.Value, 'base64').toString('utf8') : ''
  };
}

// ---------------------------------------------------------------- Jenkins
async function jenkins(ruta) {
  const autorizacion = Buffer.from(`${JENKINS_ADMIN_USER}:${JENKINS_ADMIN_PASSWORD}`).toString('base64');
  const r = await fetch(`${JOB}/${ruta}`, { headers: { authorization: `Basic ${autorizacion}` }, signal: AbortSignal.timeout(5000) });
  if (!r.ok) throw new Error(`Jenkins respondió ${r.status}`);
  return r.json();
}

async function leerDespliegues() {
  const campos = 'builds[number,result,building,timestamp,duration,changeSets[items[msg,commitId]],actions[causes[shortDescription],lastBuiltRevision[SHA1]]]{0,10}';
  const [ejecuciones, { builds }] = await Promise.all([
    jenkins('wfapi/runs?fullStages=true'), jenkins(`api/json?tree=${encodeURIComponent(campos)}`)
  ]);
  return builds.map((b) => {
    const cambios = (b.changeSets || []).flatMap((c) => c.items);
    const acciones = b.actions || [];
    let fallo = false;
    const etapas = (ejecuciones.find((e) => Number(e.id) === b.number)?.stages || [])
      .filter((e) => !e.name.startsWith('Declarative'))
      .map((e) => {
        // Jenkins marca como fallidas también las etapas que se saltó tras el primer fallo
        const estado = fallo ? 'OMITIDA' : e.status;
        fallo = fallo || e.status === 'FAILED';
        return { nombre: e.name, estado, ms: e.durationMillis };
      });
    return {
      numero: b.number, resultado: b.building ? 'EN CURSO' : b.result, inicio: b.timestamp, ms: b.duration,
      mensaje: cambios.length ? cambios[cambios.length - 1].msg : 'Primer despliegue',
      commit: (acciones.find((a) => a.lastBuiltRevision)?.lastBuiltRevision.SHA1 || '').slice(0, 7),
      automatico: acciones.some((a) => a.causes?.some((c) => /SCM change/.test(c.shortDescription))),
      etapas
    };
  });
}

// ---------------------------------------------------------------- Web
// Varias pestañas abiertas comparten la misma consulta durante unos segundos
function conCache(ms, leer) {
  let dato, vence = 0;
  return (req, res) => {
    if (Date.now() > vence) { dato = leer(); vence = Date.now() + ms; }
    dato.then((d) => res.json(d), (e) => { vence = 0; res.status(503).json({ error: e.message }); });
  };
}

const web = express();
web.use(express.static(path.join(__dirname, 'public')));
web.get('/api/estado', (req, res) => res.json({ ...servidor, app }));
web.get('/api/instancia', conCache(10000, async () => ({
  simulado: Boolean(process.env.AWS_ENDPOINT_URL),
  region: process.env.AWS_DEFAULT_REGION,
  enlaces: { app: process.env.URL_APP, jenkins: process.env.URL_JENKINS },
  instancia: await leerInstancia()
})));
web.get('/api/despliegues', conCache(1500, leerDespliegues));

web.listen(8083, () => {
  console.log('Consola disponible en http://localhost:8083');
  conectar();
});

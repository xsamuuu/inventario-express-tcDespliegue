import com.cloudbees.jenkins.plugins.sshcredentials.impl.BasicSSHUserPrivateKey
import com.cloudbees.plugins.credentials.CredentialsScope
import com.cloudbees.plugins.credentials.SystemCredentialsProvider
import jenkins.model.Jenkins
import hudson.security.HudsonPrivateSecurityRealm
import hudson.security.FullControlOnceLoggedInAuthorizationStrategy
import hudson.triggers.SCMTrigger
import org.jenkinsci.plugins.workflow.job.WorkflowJob
import org.jenkinsci.plugins.workflow.cps.CpsScmFlowDefinition
import hudson.plugins.git.GitSCM
import hudson.plugins.git.BranchSpec

def j = Jenkins.get()
def user = System.getenv('JENKINS_ADMIN_USER') ?: 'admin'
def pass = System.getenv('JENKINS_ADMIN_PASSWORD')

// Usuario administrador
def realm = new HudsonPrivateSecurityRealm(false)
realm.createAccount(user, pass)
j.setSecurityRealm(realm)
def auth = new FullControlOnceLoggedInAuthorizationStrategy()
auth.setAllowAnonymousRead(false)
j.setAuthorizationStrategy(auth)
j.setNumExecutors(2)

// Clave SSH con la que el pipeline entra a la instancia EC2
def clave = new File('/claves/clave-ec2')
if (clave.exists()) {
    def proveedor = SystemCredentialsProvider.getInstance()
    proveedor.credentials.removeAll { it.id == 'ec2-ssh' }
    proveedor.credentials.add(new BasicSSHUserPrivateKey(
        CredentialsScope.GLOBAL, 'ec2-ssh', System.getenv('EC2_USER') ?: 'ec2-user',
        new BasicSSHUserPrivateKey.DirectEntryPrivateKeySource(clave.text), '',
        'Acceso SSH a la instancia EC2'))
    proveedor.save()
}

// Job del pipeline desde el repositorio (Pipeline script from SCM).
// La definición se actualiza en cada arranque, por si cambió REPO_URL.
def repo = System.getenv('REPO_URL') ?: 'https://github.com/xsamuuu/inventario-express-tcDespliegue.git'
def name = 'inventario-express-pipeline'
def job = j.getItem(name)
def nuevo = (job == null)
if (nuevo) {
    job = j.createProject(WorkflowJob, name)
    job.setDescription('Pipeline CI/CD de Inventario Express')
}
def scm = new GitSCM(GitSCM.createRepoList(repo, null), [new BranchSpec('*/main')], null, null, [])
job.setDefinition(new CpsScmFlowDefinition(scm, 'Jenkinsfile'))
if (nuevo) {
    // Primera ejecución automática. Después manda el bloque triggers del Jenkinsfile.
    job.addTrigger(new SCMTrigger('* * * * *'))
}
job.save()
j.save()

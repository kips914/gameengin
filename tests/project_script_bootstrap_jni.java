import com.astraforge.engine.core.*;

class ProjectScriptBootstrapJniTest {
    static void check(boolean ok){if(!ok)throw new AssertionError();}
    public static void main(String[] args) {
        check(AstraProjectBootstrap.scriptsPresent());
        AstraEngine engine=new AstraEngine();AstraProjectBootstrap.apply(engine);
        check(engine.script!=null && !engine.script.isStarted());
        check(engine.scene.entities.size()==2);
        check(engine.scene.entities.get(0).projectMesh!=null);
        engine.script.start(engine);engine.advance(.25);
        float expected=(float)(1+.5*Math.sin(.25));
        check(Math.abs(engine.scene.entities.get(0).matrix[13]-expected)<1e-5);
        check(Math.abs(engine.scene.entities.get(1).matrix[13]-expected)<1e-5);
        engine.script.close(engine);
        System.out.println("Generated Android bootstrap and assets execute through host JNI OK");
    }
}

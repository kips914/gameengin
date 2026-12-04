import com.astraforge.engine.core.*;
import java.util.Locale;
class ProjectScriptPhysicsJniTest {
    static void check(boolean ok) {if(!ok)throw new AssertionError();}
    public static void main(String[] args) {
        AstraEngine e=new AstraEngine();AstraProjectBootstrap.apply(e);
        check(e.script!=null && e.physics!=null);
        ProjectAnimation.Node[] nodes=ProjectAnimationLoader.load(e.projectAssetContext);
        ProjectScriptLoader.Script[] scripts=ProjectScriptLoader.load(e.projectAssetContext,nodes.length);
        Entity[] entities=e.scene.entities.toArray(new Entity[e.scene.entities.size()]);
        try {new ProjectScriptScene(nodes,scripts,entities,new boolean[]{true,false,true,true},new boolean[]{false,false,true,false});throw new AssertionError();}catch(IllegalArgumentException expected){}
        try {new ProjectScriptScene(nodes,scripts,entities,new boolean[]{false,true,true,true},new boolean[]{false,false,true,false});throw new AssertionError();}catch(IllegalArgumentException expected){}
        try {new ProjectScriptScene(nodes,scripts,entities,new boolean[]{false,false,false,true},new boolean[]{false,false,true,false});throw new AssertionError();}catch(IllegalArgumentException expected){}
        ProjectScriptScene badMapping=new ProjectScriptScene(nodes,scripts,entities,new boolean[]{false,false,false,false},new boolean[]{false,false,false,false});
        try {badMapping.start(e);throw new AssertionError();}catch(IllegalStateException expected){}
        check(!badMapping.isStarted()); // rejected mapping releases its VM
        e.script.start(e);
        for(int frame=0;frame<500;frame++) {
            float dt=frame==100?.25f:1.f/60.f;
            e.advance(dt);
            float[] matrix=entities[2].modelMatrix.m;
            NativeSphereWorld.WorldRayHit hit=e.physics.raycast(new float[]{matrix[12],matrix[13],matrix[14],0,1,0},20,-1);
            check(hit!=null && e.physics.entityForHit(hit)==entities[2] && Math.abs(hit.distance-.68f)<1e-4);
            hit=e.physics.raycast(new float[]{0,10,0,0,-1,0},20,0);
            check(hit!=null && e.physics.entityForHit(hit)==entities[3]);
            hit=e.physics.raycast(new float[]{20,0,0,0,-1,0},20,-1);check(hit!=null && e.physics.entityForHit(hit)==null);
            try {e.physics.raycast(new float[]{0,0,0,0,0,0},20,-1);throw new AssertionError();}catch(IllegalArgumentException expected){}
            if(frame==0||frame==59||frame==239||frame==499) {
                for(Entity entity:e.scene.entities)for(float v:entity.modelMatrix.m)System.out.printf(Locale.US,"%.9g ",v);
                System.out.println();
            }
        }
        float before=e.scene.entities.get(2).modelMatrix.m[13];
        e.script.close(e);e.script.start(e);
        check(Math.abs(e.scene.entities.get(2).modelMatrix.m[13]-before)<1e-6);
        e.advance(1.f/60.f);check(Math.abs(e.scene.entities.get(2).modelMatrix.m[13]-before)<.1);
        // Removing or replacing physics while its transforms are masked must fail.
        try {e.installProjectSpherePhysics(null);throw new AssertionError();}catch(IllegalStateException expected){}
        e.script.close(e);
        // A generic programmatic binding must not silently overwrite a physics entity.
        NativeSceneRuntime runtime=new NativeSceneRuntime();
        runtime.addNode(-1,new float[]{0,0,0,0,0,0,1,1,1});runtime.start();
        NativeSceneBinding conflicting=new NativeSceneBinding(runtime,new Entity[]{e.scene.entities.get(2)});
        try {e.installNativeSceneBinding(conflicting);throw new AssertionError();}catch(IllegalStateException expected){}
        runtime.close();
    }
}

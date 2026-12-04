import com.astraforge.engine.core.*;
import java.util.Locale;
/** Exercise generated maximum mixed bootstrap and print snapshots for C++ parity. */
class MaxMixedPhysicsJniTest {
    public static void main(String[] args) {
        AstraEngine engine=new AstraEngine();AstraProjectBootstrap.apply(engine);
        if(engine.scene.entities.size()!=256 || engine.script==null || engine.physics==null)throw new AssertionError("Incomplete scene");
        engine.script.start(engine);
        try {
            for(int frame=0;frame<500;frame++) {
                float dt=frame==100?.25f:1.f/60.f;
                engine.advance(dt);
                if(frame==0||frame==59||frame==239||frame==499) {
                    for(Entity entity:engine.scene.entities)for(float value:entity.modelMatrix.m)System.out.printf(Locale.US,"%.9g ",value);
                    System.out.println();
                }
            }
            if(engine.script.newlyDisabled()!=0)throw new AssertionError("Script disabled");
        } finally {engine.script.close(engine);}
    }
}

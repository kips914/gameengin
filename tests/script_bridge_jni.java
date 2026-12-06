import com.astraforge.engine.core.NativeSceneRuntime;
import java.io.ByteArrayOutputStream;
import java.io.FileInputStream;

class ScriptBridgeJniTest {
    static void check(boolean value) {if(!value)throw new AssertionError();}
    static byte[] read(String file) throws Exception {
        FileInputStream in=new FileInputStream(file);ByteArrayOutputStream out=new ByteArrayOutputStream();
        try {byte[] b=new byte[1024];int n;while((n=in.read(b))!=-1)out.write(b,0,n);return out.toByteArray();}
        finally {in.close();}
    }
    public static void main(String[] args) throws Exception {
        check(args.length==2);
        for(String file:args) {
            NativeSceneRuntime scene=new NativeSceneRuntime();
            try {
                float[] node={0,0,0,0,0,0,1,1,1};check(scene.addNode(-1,node)==0);
                check(scene.addScript(0,read(file))==NativeSceneRuntime.SCRIPT_OK);
                scene.start();scene.tick(.25);float[] m=scene.matrices();
                check(scene.scriptResult(0)[2]==1);
                check(Math.abs(m[13]-(1+Math.sin(.25)*.5))<.00001);
                check(Math.abs(m[0]-Math.cos(Math.toRadians(7.5)))<.00001);
            } finally {scene.close();}
        }
        System.out.println("TypeScript and CoffeeScript generated scripts run through host JNI OK");
    }
}

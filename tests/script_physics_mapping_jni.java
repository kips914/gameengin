import com.astraforge.engine.core.NativeSceneRuntime;
import java.lang.reflect.Field;
import java.lang.reflect.Method;
import java.util.Arrays;
import java.util.Random;

// Host JNI snapshot path, independently varied body/static mappings. The test
// uses axis-aligned boxes, spheres and capsules with the same analytic top.
class ScriptPhysicsMappingJniTest {
    static void check(boolean ok) {if(!ok)throw new AssertionError();}
    public static void main(String[] args) throws Exception {
        NativeSceneRuntime scene=new NativeSceneRuntime();
        for(int i=0;i<256;i++)scene.addNode(-1,new float[]{0,0,0,0,0,0,1,1,1});
        String source="let ray;function update(dt,self){let f=ray||self.raycast;ray=self.raycast;"+
            "let a=f(0,10,0,0,-1,0,30),b=f(0,10,50,0,-1,0,30),c=f(0,10,100,0,-1,0,30);"+
            "if(a===null||a.kind!==0||a.index!==0||a.distance!==9.5||b===null||b.kind!==1||b.index!==0||b.distance!==14||c===null||c.kind!==1||c.distance!==14||c.nodeIndex!==-1)throw 1;"+
            "let a1=f(0,10,0,0,-1,0,30,-1,1),b2=f(0,10,50,0,-1,0,30,-1,2);"+
            "if(a1===null||a1.nodeIndex!==a.nodeIndex||b2===null||b2.nodeIndex!==b.nodeIndex||f(0,10,0,0,-1,0,30,-1,2)!==null||f(0,10,50,0,-1,0,30,-1,1)!==null)throw 2;"+
            "self.x=a.nodeIndex;self.y=b.nodeIndex;self.z=c.nodeIndex;}";
        check(scene.addScript(0,source.getBytes("UTF-8"))==NativeSceneRuntime.SCRIPT_OK);scene.start();
        Field handleField=NativeSceneRuntime.class.getDeclaredField("handle");handleField.setAccessible(true);long handle=handleField.getLong(scene);
        Method tick=NativeSceneRuntime.class.getDeclaredMethod("tickWithPhysicsNative",long.class,double.class,float[].class,int[].class,float[].class,int[].class,int[].class);tick.setAccessible(true);
        Random rng=new Random(0x91436);
        int cases=Integer.getInteger("af.mapping.cases",1000);
        if(cases<1 || cases>100000)throw new IllegalArgumentException("Invalid case count");
        for(int frame=0;frame<cases;frame++) {
            int n=frame==0?128:1+rng.nextInt(128),m=frame==0?128:2+rng.nextInt(127);
            float[] bodies=new float[n*13],shapes=new float[m*10];int[] types=new int[m],bodyNodes=new int[n],staticNodes=new int[m];
            Arrays.fill(bodyNodes,-1);Arrays.fill(staticNodes,-1);
            for(int i=0;i<n;i++) {int p=i*13;bodies[p]=i*10;bodies[p+9]=.5f;bodies[p+10]=1;bodies[p+11]=.2f;bodies[p+12]=.5f;}
            for(int i=0;i<m;i++) {
                int p=i*10;types[i]=i==m-1?1:(frame+i)%3;shapes[p]=i==m-1?0:i*10;
                shapes[p+1]=-5;shapes[p+2]=i==m-1?100:50;shapes[p+6]=1;
                if(types[i]==0){shapes[p+7]=1;shapes[p+8]=1;shapes[p+9]=1;}
                else if(types[i]==1)shapes[p+7]=1;
                else {shapes[p+7]=.5f;shapes[p+8]=.5f;}
            }
            int dynamic=rng.nextInt(256),stat=rng.nextInt(255);if(stat>=dynamic)stat++;
            bodyNodes[0]=frame%11==0?-1:dynamic;staticNodes[0]=frame%13==0?-1:stat;
            float[] bodiesBefore=bodies.clone(),shapesBefore=shapes.clone();int[] bodyBefore=bodyNodes.clone(),staticBefore=staticNodes.clone();
            tick.invoke(null,handle,0.0,bodies,types,shapes,bodyNodes,staticNodes);
            float[] matrix=scene.matrices();
            check(matrix[12]==bodyNodes[0] && matrix[13]==staticNodes[0] && matrix[14]==-1);
            check(Arrays.equals(bodies,bodiesBefore) && Arrays.equals(shapes,shapesBefore) && Arrays.equals(bodyNodes,bodyBefore) && Arrays.equals(staticNodes,staticBefore));
        }
        check(scene.scriptResult(0)[2]==1);scene.close();
        System.out.println(cases+" host JNI snapshots: filtered body/static/floor rays and shuffled node mappings OK");
    }
}

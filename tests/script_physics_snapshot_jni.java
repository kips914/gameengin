import com.astraforge.engine.core.NativeSceneRuntime;
import java.lang.reflect.*;
import java.util.Arrays;

class ScriptPhysicsSnapshotJniTest {
    static void check(boolean v){if(!v)throw new AssertionError();}
    static void invalid(Method tick,long h,float[] bodies,int[] types,float[] shapes,int[] nodes) throws Exception {
        int[] staticNodes=new int[types.length];Arrays.fill(staticNodes,-1);
        invalid(tick,h,bodies,types,shapes,nodes,staticNodes);
    }
    static void invalid(Method tick,long h,float[] bodies,int[] types,float[] shapes,int[] nodes,int[] staticNodes) throws Exception {
        try {tick.invoke(null,h,.25,bodies,types,shapes,nodes,staticNodes);throw new AssertionError();}
        catch(InvocationTargetException e){check(e.getCause() instanceof IllegalArgumentException);}
    }
    public static void main(String[] args) throws Exception {
        NativeSceneRuntime scene=new NativeSceneRuntime();
        Field handleField=NativeSceneRuntime.class.getDeclaredField("handle");handleField.setAccessible(true);long handle=handleField.getLong(scene);
        Method tick=NativeSceneRuntime.class.getDeclaredMethod("tickWithPhysicsNative",long.class,double.class,float[].class,int[].class,float[].class,int[].class,int[].class);tick.setAccessible(true);
        scene.addNode(-1,new float[]{0,0,0,0,0,0,1,1,1});
        scene.addNode(-1,new float[]{0,0,0,0,0,0,1,1,1});
        String source="let saved;function update(dt,self){let h=self.raycast(0,0,0,1,0,0,10);if(h===null||h.nodeIndex!==1||self.bodyCount!==1||self.body(1)!==null||self.raycast(0,0,0,1,0,0,10,0).nodeIndex!==-1)throw 1;let q=self.raycast(0,0,0,1,0,0,10,-1,1),r=self.raycast(0,0,0,1,0,0,10,-1,2);if(q===null||q.kind!==0||q.nodeIndex!==1||r===null||r.kind!==1||r.nodeIndex!==-1)throw 4;let rejected=0;for(let mask of [0,4,1.5,'1',NaN])try{self.raycast(0,0,0,1,0,0,10,-1,mask)}catch(e){rejected++}if(rejected!==5)throw 5;let b=(saved||self.body)(0);saved=self.body;if(b.position.x!==3||b.radius!==.5||b.nodeIndex!==1||self.bodyForNode(1).index!==0||self.bodyForNode(0)!==null)throw 2;b.position.x=900;if(self.body(0).position.x!==3)throw 3;self.x=h.distance;self.y+=dt;self.z=b.velocity.y;}";
        check(scene.addScript(0,source.getBytes("UTF-8"))==NativeSceneRuntime.SCRIPT_OK);scene.start();
        float[] bodies={3,0,0,0,-2,0,0,0,0,.5f,1,0,.5f},shapes={6,0,0,0,0,0,1,1,1,1};int[] types={0},nodes={1},staticNodes={-1};
        float[] bodiesCopy=bodies.clone(),shapeCopy=shapes.clone();int[] typeCopy=types.clone();
        tick.invoke(null,handle,.25,bodies,types,shapes,nodes,staticNodes);float[] matrix=scene.matrices();
        check(Math.abs(matrix[12]-2.5f)<1e-6 && Math.abs(matrix[13]-.25f)<1e-6 && matrix[14]==-2);
        check(Arrays.equals(bodies,bodiesCopy) && Arrays.equals(shapes,shapeCopy) && Arrays.equals(types,typeCopy));
        invalid(tick,handle,null,types,shapes,nodes);invalid(tick,handle,bodies,types,new float[9],nodes);
        float[] invalidBodies=bodies.clone();invalidBodies[9]=0;invalid(tick,handle,invalidBodies,types,shapes,nodes);
        invalid(tick,handle,bodies,new int[]{3},shapes,nodes); // project snapshot intentionally rejects meshes
        invalid(tick,handle,new float[129*13],types,shapes,nodes);
        invalid(tick,handle,bodies,types,shapes,null);
        invalid(tick,handle,bodies,types,shapes,new int[0]);
        invalid(tick,handle,bodies,types,shapes,new int[]{2});
        invalid(tick,handle,bodies,types,shapes,new int[]{-2});
        float[] two=new float[26];System.arraycopy(bodies,0,two,0,13);System.arraycopy(bodies,0,two,13,13);
        invalid(tick,handle,two,types,shapes,new int[]{1,1});
        invalid(tick,handle,bodies,types,shapes,nodes,null);
        invalid(tick,handle,bodies,types,shapes,nodes,new int[0]);
        invalid(tick,handle,bodies,types,shapes,nodes,new int[]{2});
        invalid(tick,handle,bodies,types,shapes,nodes,new int[]{-2});
        invalid(tick,handle,bodies,types,shapes,nodes,new int[]{1}); // body/static overlap
        float[] twoShapes=new float[20];System.arraycopy(shapes,0,twoShapes,0,10);System.arraycopy(shapes,0,twoShapes,10,10);
        invalid(tick,handle,bodies,new int[]{0,0},twoShapes,nodes,new int[]{0,0});
        check(Arrays.equals(scene.matrices(),matrix));
        bodies[4]=-4;
        tick.invoke(null,handle,.25,bodies,types,shapes,nodes,staticNodes);matrix=scene.matrices();check(Math.abs(matrix[13]-.5f)<1e-6 && matrix[14]==-4);
        scene.close();
        try {tick.invoke(null,handle,.25,bodies,types,shapes,nodes,staticNodes);throw new AssertionError();}
        catch(InvocationTargetException e){check(e.getCause() instanceof IllegalStateException);}

        // Mapping is explicit and not assumed to match body order; saved lookup
        // uses the current snapshot, while unmapped bodies remain readable by index.
        NativeSceneRuntime mapped=new NativeSceneRuntime();
        long h=handleField.getLong(mapped);
        for(int i=0;i<4;i++)mapped.addNode(-1,new float[]{0,0,0,0,0,0,1,1,1});
        String lookup="let saved;function update(dt,self){let f=saved||self.bodyForNode;saved=self.bodyForNode;let b=f(3);if(self.bodyCount!==4||b===null||self.body(2).nodeIndex!==-1||self.body(3).nodeIndex!==-1||f(2)!==null)throw 1;self.x=b.index;}";
        check(mapped.addScript(0,lookup.getBytes("UTF-8"))==NativeSceneRuntime.SCRIPT_OK);mapped.start();
        float[] four=new float[52];for(int i=0;i<4;i++)System.arraycopy(bodies,0,four,i*13,13);
        int[] mapping={3,1,-1,-1};
        tick.invoke(null,h,.25,four,types,shapes,mapping,staticNodes);check(mapped.matrices()[12]==0);
        mapping[0]=1;mapping[1]=3;
        tick.invoke(null,h,.25,four,types,shapes,mapping,staticNodes);check(mapped.matrices()[12]==1);
        mapped.close();
    }
}

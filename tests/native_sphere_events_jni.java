import com.astraforge.engine.core.NativeSphereWorld;
import com.astraforge.engine.core.ContactPairTracker;
import com.astraforge.example.NativeContactPairTrackerExample;
import java.util.Arrays;

class NativeSphereEventsJniTest {
    static void check(boolean b){if(!b)throw new AssertionError();}
    static void same(float[] a,float[] b){check(Arrays.equals(a,b));}
    static void same(int[] a,int[] b){check(Arrays.equals(a,b));}
    static void invalid(float[] bodies,float[] cfg,int iterations,int[] types,float[] shapes,float[] vertices,int[] triangles,
                        float[] materials,float dt,int[] ids,float[] geo,int[] summary) {
        float[] copy=bodies.clone(),geoCopy=geo==null?null:geo.clone();
        int[] idCopy=ids==null?null:ids.clone(),sumCopy=summary==null?null:summary.clone();
        try {NativeSphereWorld.stepWithContacts(bodies,cfg,iterations,types,shapes,vertices,triangles,materials,dt,ids,geo,summary);throw new AssertionError();}
        catch(IllegalArgumentException expected){}
        same(copy,bodies);if(ids!=null)same(idCopy,ids);if(geo!=null)same(geoCopy,geo);if(summary!=null)same(sumCopy,summary);
    }
    public static void main(String[] args) {
        float[] cfg={0,0,0,.5f};int[] types={0};float[] shape={0,-.5f,0,0,0,0,1,5,.5f,5};
        float[] bodies={0,.49f,0,0,0,0,0,0,0,.5f,1,0,.5f,.9f,.49f,0,0,0,0,0,0,0,.5f,1,0,.5f};
        float[] baseline=bodies.clone();int[] ids=new int[4*8];float[] geo=new float[7*8];int[] summary={-1,-1};
        Arrays.fill(ids,-99);Arrays.fill(geo,-99);
        int visits=NativeSphereWorld.stepWithContacts(bodies,cfg,8,types,shape,null,null,null,.001f,ids,geo,summary);
        check(summary[0]==3 && summary[1]==3 && visits>=3);
        check(ids[0]==0 && ids[1]==0 && ids[2]==1 && ids[3]==-1 && geo[3]<-.99f && geo[6]>0);
        check(ids[4]==1 && ids[5]==0 && ids[6]==0 && ids[7]==-1 && geo[7+4]>.99f);
        check(ids[8]==1 && ids[9]==1 && ids[10]==0 && ids[11]==-1 && ids[12]==-99 && geo[21]==-99);
        ContactPairTracker tracker=new ContactPairTracker();int[] transitions=new int[ContactPairTracker.MAX_TRANSITIONS*4],written={-1};
        check(tracker.seed(new int[0],0,0,2,1,0)==ContactPairTracker.Status.OK);
        check(tracker.update(ids,summary[0],summary[1],2,1,1,transitions,written)==ContactPairTracker.Status.OK && written[0]==3);
        for(int i=0;i<3;i++)check(transitions[4*i]==ContactPairTracker.BEGIN);
        float[] detached=bodies.clone();detached[1]=10;detached[13]=100;detached[14]=10;
        NativeSphereWorld.stepWithContacts(detached,cfg,8,types,shape,null,null,null,.001f,ids,geo,summary);
        check(tracker.update(ids,summary[0],summary[1],2,1,2,transitions,written)==ContactPairTracker.Status.OK && written[0]==3);
        for(int i=0;i<3;i++)check(transitions[4*i]==ContactPairTracker.END);
        // Simulate two more successful physics steps but omit snapshot number 3.
        NativeSphereWorld.stepWithContacts(detached,cfg,8,types,shape,null,null,null,.001f,ids,geo,summary);
        NativeSphereWorld.stepWithContacts(detached,cfg,8,types,shape,null,null,null,.001f,ids,geo,summary);
        check(tracker.update(ids,summary[0],summary[1],2,1,4,transitions,written)==ContactPairTracker.Status.GAP && !tracker.isSeeded());
        check(tracker.seed(ids,summary[0],summary[1],2,1,4)==ContactPairTracker.Status.OK);
        detached[0]=0;detached[1]=.49f;detached[2]=0;
        NativeSphereWorld.stepWithContacts(detached,cfg,8,types,shape,null,null,null,.001f,ids,geo,summary);
        check(tracker.update(ids,summary[0],summary[1],2,1,5,transitions,written)==ContactPairTracker.Status.OK && written[0]==1 && transitions[0]==ContactPairTracker.BEGIN);
        NativeSphereWorld.step(baseline,cfg,8,types,shape,null,null,.001f);same(bodies,baseline);
        float[] reset={0,.49f,0,0,0,0,0,0,0,.5f,1,0,.5f,.9f,.49f,0,0,0,0,0,0,0,.5f,1,0,.5f};
        int[] single=new int[4],totals={5,6};float[] one=new float[7];
        NativeSphereWorld.stepWithContacts(reset,cfg,8,types,shape,null,null,null,.001f,single,one,totals);
        check(totals[0]==1 && totals[1]==3 && single[0]==0);
        reset=new float[]{0,.49f,0,0,0,0,0,0,0,.5f,1,0,.5f,.9f,.49f,0,0,0,0,0,0,0,.5f,1,0,.5f};
        NativeSphereWorld.stepWithContacts(reset,cfg,8,types,shape,null,null,null,.001f,new int[0],new float[0],totals);
        check(totals[0]==0 && totals[1]==3);
        // Mesh event identifies the triangle and points outward toward the sphere.
        float[] sphere={0,.49f,0,0,0,0,0,0,0,.5f,1,0,.5f};
        int[] meshType={3},triangle={0,1,2};float[] meshShape={0,0,0,0,0,0,1,0,0,0},verts={-5,0,-5,5,0,-5,0,0,5};
        NativeSphereWorld.stepWithContacts(sphere,cfg,4,meshType,meshShape,verts,triangle,null,.001f,single,one,totals);
        check(totals[0]==1 && single[0]==1 && single[2]==0 && single[3]==0 && one[4]>.99f);
        sphere=new float[]{0,.49f,0,0,0,0,0,0,0,.5f,1,0,.5f};
        invalid(sphere,cfg,0,types,shape,null,null,null,.001f,single,one,totals);
        invalid(sphere,cfg,4,types,shape,null,null,null,.001f,new int[5],one,totals);
        invalid(sphere,cfg,4,types,shape,null,null,null,.001f,single,new float[6],totals);
        invalid(sphere,cfg,4,types,shape,null,null,null,.001f,new int[257*4],new float[257*7],totals);
        invalid(sphere,cfg,4,types,shape,null,null,null,.001f,null,one,totals);
        // Output arrays cannot alias input or each other; failure doesn't mutate any array.
        float[] geomAndBodies=new float[91];int[] ids2=new int[52];
        for(int i=0;i<7;i++){geomAndBodies[i*13+9]=.5f;geomAndBodies[i*13+10]=1;geomAndBodies[i*13+12]=.5f;}
        invalid(geomAndBodies,cfg,4,new int[0],new float[0],null,null,null,.001f,ids2,geomAndBodies,totals);
        int[] aliasedTypeAndIds={0,0,0,0};float[] fourShapes=new float[40];
        for(int i=0;i<4;i++){fourShapes[i*10+6]=1;fourShapes[i*10+7]=1;fourShapes[i*10+8]=1;fourShapes[i*10+9]=1;}
        invalid(sphere,cfg,4,aliasedTypeAndIds,fourShapes,null,null,null,.001f,aliasedTypeAndIds,one,totals);
        int[] sameIndicesAndSummary=new int[2];
        invalid(sphere,cfg,4,types,shape,null,null,null,.001f,sameIndicesAndSummary,new float[0],sameIndicesAndSummary);
        int[] aliasedTypes={0};invalid(sphere,cfg,4,aliasedTypes,shape,null,null,null,.001f,aliasedTypes,new float[0],totals);
        check(NativeContactPairTrackerExample.demo()==3);
        System.out.println("Contact observations host JNI: records, mesh, truncation, invalid input and aliasing OK");
    }
}

import com.astraforge.engine.core.NativeSphereWorld;
import com.astraforge.example.NativeSphereWorldRayExample;
import java.io.*;
import java.lang.reflect.*;
import java.util.*;
class SphereWorldQueryJniTest {
    static void check(boolean value){if(!value)throw new AssertionError();}
    static void checks() throws Exception {
        check(Math.abs(NativeSphereWorldRayExample.demo()-2.5)<1e-6);
        float[] bodies={3,0,0,0,0,0,0,0,0,.5f,1,0,.5f, 6,0,0,0,0,0,0,0,0,.5f,1,0,.5f};
        int[] types={0,0};float[] shapes={3,0,0,0,0,0,1,.5f,.5f,.5f, 10,0,0,0,0,0,1,.5f,.5f,.5f};
        float[] ray={0,0,0,3,0,0};float[] before=bodies.clone();
        NativeSphereWorld.WorldRayHit h=NativeSphereWorld.raycastWorld(bodies,types,shapes,null,null,ray,20,-1);
        check(h.kind==NativeSphereWorld.HIT_BODY && h.index==0 && h.triangle==-1 && Math.abs(h.distance-2.5)<1e-6 && h.normal[0]<-.99);
        h=NativeSphereWorld.raycastWorld(bodies,types,shapes,null,null,ray,20,0);
        check(h.kind==NativeSphereWorld.HIT_STATIC && h.index==0 && Arrays.equals(before,bodies));
        check(NativeSphereWorld.raycastWorld(bodies,types,shapes,null,null,new float[]{0,0,0,0,1,0},20,-1)==null);
        try {NativeSphereWorld.raycastWorld(bodies,types,shapes,null,null,ray,20,2);throw new AssertionError();}catch(IllegalArgumentException expected){}
        bodies[22]=0; // invalid ignored body still invalidates whole query
        try {NativeSphereWorld.raycastWorld(bodies,types,shapes,null,null,ray,20,1);throw new AssertionError();}catch(IllegalArgumentException expected){}
        bodies[22]=.5f;
        h=NativeSphereWorld.raycastWorld(new float[0],new int[]{2},new float[]{0,0,0,0,0,0,1,.5f,1,0},null,null,new float[]{0,3,0,0,-1,0},10,-1);
        check(h.kind==NativeSphereWorld.HIT_STATIC && h.index==0 && Math.abs(h.distance-1.5)<1e-6 && h.normal[1]>.99);
        int[] mt={3},idx={0,1,2};float[] shape={2,0,0,0,0,0,1,0,0,0},verts={0,-1,-1,0,1,-1,0,0,1};
        h=NativeSphereWorld.raycastWorld(new float[0],mt,shape,verts,idx,ray,20,-1);
        check(h.kind==NativeSphereWorld.HIT_STATIC && h.index==0 && h.triangle==0 && Math.abs(h.distance-2)<1e-6 && h.normal[0]>.99);
        Method nativeQuery=NativeSphereWorld.class.getDeclaredMethod("raycastWorldNative",float[].class,int[].class,float[].class,float[].class,int[].class,float[].class,float.class,int.class,int[].class,float[].class);
        nativeQuery.setAccessible(true);int[] out={42,42,42};float[] geo={42,42,42,42,42,42,42};
        int status=((Integer)nativeQuery.invoke(null,bodies,types,shapes,null,null,new float[]{0,0,0,0,1,0},20f,-1,out,geo)).intValue();
        check(status==0 && Arrays.equals(out,new int[]{42,42,42}) && geo[0]==42);
        status=((Integer)nativeQuery.invoke(null,bodies,types,shapes,null,null,ray,20f,2,out,geo)).intValue();
        check(status==-1 && Arrays.equals(out,new int[]{42,42,42}) && geo[0]==42);
        int[] aliasTypes={0,0,0};float[] threeShapes=new float[30];for(int i=0;i<3;i++){threeShapes[10*i+6]=1;threeShapes[10*i+7]=threeShapes[10*i+8]=threeShapes[10*i+9]=1;}
        int[] copy=aliasTypes.clone();status=((Integer)nativeQuery.invoke(null,bodies,aliasTypes,threeShapes,null,null,ray,20f,-1,aliasTypes,geo)).intValue();
        check(status==-1 && Arrays.equals(copy,aliasTypes) && geo[0]==42);
        int[] invalidIndices={-1,1,2};int[] invalidCopy=invalidIndices.clone();
        status=((Integer)nativeQuery.invoke(null,new float[0],mt,shape,verts,invalidIndices,ray,20f,-1,out,geo)).intValue();
        check(status==-1 && Arrays.equals(out,new int[]{42,42,42}) && geo[0]==42 && Arrays.equals(invalidIndices,invalidCopy));
        status=((Integer)nativeQuery.invoke(null,bodies,types,shapes,null,null,new float[]{0,0,0,0,0,0},20f,-1,out,geo)).intValue();
        check(status==-1 && Arrays.equals(out,new int[]{42,42,42}) && geo[0]==42);
        status=((Integer)nativeQuery.invoke(null,bodies,types,shapes,null,null,ray,Float.NaN,-1,out,geo)).intValue();
        check(status==-1 && Arrays.equals(out,new int[]{42,42,42}) && geo[0]==42);
        status=((Integer)nativeQuery.invoke(null,bodies,types,shapes,null,null,ray,20f,-2,out,geo)).intValue();
        check(status==-1 && Arrays.equals(out,new int[]{42,42,42}) && geo[0]==42);
        check(NativeSphereWorld.raycastWorld(new float[0],new int[0],new float[0],null,null,ray,20,-1)==null);
        try {NativeSphereWorld.raycastWorld(null,types,shapes,null,null,ray,20,-1);throw new AssertionError();}catch(IllegalArgumentException expected){}
        float[] maxBodies=new float[128*13],maxShapes=new float[128*10];int[] maxTypes=new int[128];
        for(int i=0;i<128;i++) {
            int b=i*13,c=i*10;maxBodies[b]=1000+10*i;maxBodies[b+9]=.5f;maxBodies[b+10]=1;maxBodies[b+12]=.5f;
            maxShapes[c]=-1000-10*i;maxShapes[c+6]=1;maxShapes[c+7]=maxShapes[c+8]=maxShapes[c+9]=.5f;
        }
        float[] maxBefore=maxBodies.clone();
        h=NativeSphereWorld.raycastWorld(maxBodies,maxTypes,maxShapes,null,null,ray,3000,0);
        check(h.kind==NativeSphereWorld.HIT_BODY && h.index==1 && Math.abs(h.distance-1009.5)<1e-6 && Arrays.equals(maxBodies,maxBefore));
        int[] meshTypes={3,3,3};float[] meshShapes=new float[30];for(int i=0;i<3;i++)meshShapes[i*10+6]=1;
        float[] tooManyVertices=new float[300000];
        try {NativeSphereWorld.raycastWorld(new float[0],meshTypes,meshShapes,tooManyVertices,idx,ray,20,-1);throw new AssertionError();}catch(IllegalArgumentException expected){}
        float[] batchRays={0,0,0,3,0,0,20, 0,0,0,0,1,0,20, 0,0,0,3,0,0,20};int[] ignores={-1,-1,0};
        NativeSphereWorld.WorldRayHit[] batch=NativeSphereWorld.raycastWorldBatch(bodies,types,shapes,null,null,batchRays,ignores);
        check(batch.length==3 && batch[0].kind==NativeSphereWorld.HIT_BODY && batch[0].index==0 && batch[1]==null && batch[2].kind==NativeSphereWorld.HIT_STATIC);
        check(NativeSphereWorld.raycastWorldBatch(bodies,types,shapes,null,null,new float[0],new int[0]).length==0);
        try {NativeSphereWorld.raycastWorldBatch(bodies,types,shapes,null,null,new float[65*7],new int[65]);throw new AssertionError();}catch(IllegalArgumentException expected){}
        Method batchNative=NativeSphereWorld.class.getDeclaredMethod("raycastWorldBatchNative",float[].class,int[].class,float[].class,float[].class,int[].class,float[].class,int[].class,int[].class,int[].class,float[].class);
        batchNative.setAccessible(true);int[] statuses={42,42,42},ids=new int[9];float[] geometry=new float[21];Arrays.fill(ids,42);Arrays.fill(geometry,42);
        float[] invalidRays=batchRays.clone();invalidRays[17]=0;
        int batched=((Integer)batchNative.invoke(null,bodies,types,shapes,null,null,invalidRays,ignores,statuses,ids,geometry)).intValue();
        check(batched==-1 && statuses[0]==42 && ids[0]==42 && geometry[0]==42);
        float[] extreme=bodies.clone();extreme[13]=1e9f;
        float[] extremeRays={0,0,0,1,0,0,10, 1e9f,0,0,1,0,0,1};int[] extremeIgnores={-1,-1};
        int[] extremeStatus={42,42},extremeIds=new int[6];float[] extremeGeometry=new float[14];Arrays.fill(extremeIds,42);Arrays.fill(extremeGeometry,42);
        batched=((Integer)batchNative.invoke(null,extreme,new int[0],new float[0],null,null,extremeRays,extremeIgnores,extremeStatus,extremeIds,extremeGeometry)).intValue();
        check(batched==-1 && extremeStatus[0]==42 && extremeIds[0]==42 && extremeGeometry[0]==42);
        batched=((Integer)batchNative.invoke(null,bodies,types,shapes,null,null,batchRays,ignores,ignores,ids,geometry)).intValue();
        check(batched==-1 && ignores[0]==-1 && ids[0]==42 && geometry[0]==42);
        batched=((Integer)batchNative.invoke(null,bodies,types,shapes,null,null,batchRays,ignores,statuses,ids,batchRays)).intValue();
        check(batched==-1 && statuses[0]==42 && ids[0]==42);
        // Full-size batches contain independent hit/miss/ignore combinations, including meshes.
        Random random=new Random(0x4ab513L);int[] mixedTypes={0,3};
        float[] mixedShapes={4,0,0,0,0,0,1,.5f,.5f,.5f, 8,0,0,0,0,0,1,0,0,0};
        for(int pass=0;pass<50;pass++) {
            float[] all=new float[64*7];int[] ignored=new int[64];
            for(int i=0;i<64;i++) {
                int j=i*7;all[j]=(random.nextFloat()-.5f)*4;all[j+1]=(random.nextFloat()-.5f)*4;all[j+2]=(random.nextFloat()-.5f)*4;
                all[j+3]=.1f+random.nextFloat()*2;all[j+4]=(random.nextFloat()-.5f)*.5f;all[j+5]=(random.nextFloat()-.5f)*.5f;
                all[j+6]=random.nextFloat()*20;ignored[i]=random.nextInt(3)-1;
            }
            NativeSphereWorld.WorldRayHit[] hs=NativeSphereWorld.raycastWorldBatch(bodies,mixedTypes,mixedShapes,verts,idx,all,ignored);
            for(int i=0;i<64;i++) {
                float[] one=new float[6];System.arraycopy(all,i*7,one,0,6);
                NativeSphereWorld.WorldRayHit single=NativeSphereWorld.raycastWorld(bodies,mixedTypes,mixedShapes,verts,idx,one,all[i*7+6],ignored[i]);
                check((single==null)==(hs[i]==null));
                if(single!=null)check(single.kind==hs[i].kind && single.index==hs[i].index && single.triangle==hs[i].triangle &&
                    single.distance==hs[i].distance && Arrays.equals(single.point,hs[i].point) && Arrays.equals(single.normal,hs[i].normal));
            }
        }
        // Analytic mesh oracle: rays aimed at the centroid from both sides of
        // a translated, arbitrarily Y-rotated triangle. The winding is fixed.
        float[] triangle={0,-2,-1, 0,2,-1, 0,0,2};
        for(int pass=0;pass<250;pass++) {
            double angle=random.nextDouble()*Math.PI*2;
            float qy=(float)Math.sin(angle/2),qw=(float)Math.cos(angle/2);double qn=Math.hypot(qy,qw);
            double unitY=qy/qn,unitW=qw/qn,nx=1-2*unitY*unitY,nz=-2*unitY*unitW;
            float px=(random.nextFloat()-.5f)*20,py=(random.nextFloat()-.5f)*20,pz=(random.nextFloat()-.5f)*20;
            float[] posed={px,py,pz,0,qy,0,qw,0,0,0},meshRays=new float[8*7];int[] meshIgnores=new int[8];Arrays.fill(meshIgnores,-1);
            for(int i=0;i<8;i++) {
                double distance=1+i*.4,side=(i%2==0)?1:-1;int j=i*7;
                meshRays[j]=(float)(px+side*nx*distance);meshRays[j+1]=py;meshRays[j+2]=(float)(pz+side*nz*distance);
                meshRays[j+3]=(float)(-side*nx);meshRays[j+5]=(float)(-side*nz);meshRays[j+6]=10;
            }
            NativeSphereWorld.WorldRayHit[] meshHits=NativeSphereWorld.raycastWorldBatch(new float[0],new int[]{3},posed,triangle,idx,meshRays,meshIgnores);
            for(int i=0;i<8;i++) {
                NativeSphereWorld.WorldRayHit mh=meshHits[i];check(mh!=null && mh.kind==NativeSphereWorld.HIT_STATIC && mh.index==0 && mh.triangle==0);
                check(Math.abs(mh.distance-(1+i*.4))<1e-4 && Math.abs(mh.point[0]-px)<1e-4 && Math.abs(mh.point[1]-py)<1e-4 && Math.abs(mh.point[2]-pz)<1e-4);
                check(Math.abs(mh.normal[0]-nx)<1e-5 && Math.abs(mh.normal[1])<1e-5 && Math.abs(mh.normal[2]-nz)<1e-5);
            }
        }
        int[] atLimitTypes={3,3};float[] atLimitShapes=new float[20];atLimitShapes[6]=atLimitShapes[16]=1;
        float[] atLimitVertices=new float[300000];
        // 20 x 200,000 vertices accepted; 21 exceeds the aggregate work limit.
        float[] atLimitRays=new float[140];int[] atLimitIgnores=new int[20];Arrays.fill(atLimitIgnores,-1);
        for(int i=0;i<20;i++){atLimitRays[i*7+3]=1;atLimitRays[i*7+6]=1;}
        check(NativeSphereWorld.raycastWorldBatch(new float[0],atLimitTypes,atLimitShapes,atLimitVertices,idx,atLimitRays,atLimitIgnores).length==20);
        float[] overLimitRays=Arrays.copyOf(atLimitRays,147);overLimitRays[20*7+3]=1;overLimitRays[20*7+6]=1;
        int[] overLimitIgnores=new int[21];Arrays.fill(overLimitIgnores,-1);
        try {NativeSphereWorld.raycastWorldBatch(new float[0],atLimitTypes,atLimitShapes,atLimitVertices,idx,overLimitRays,overLimitIgnores);throw new AssertionError();}catch(IllegalArgumentException expected){}
    }
    public static void main(String[] args) throws Exception {
        checks();Scanner in=new Scanner(new BufferedInputStream(new FileInputStream(args[0])));in.useLocale(Locale.US);int samples=in.nextInt();
        for(int s=0;s<samples;s++) {
            int n=in.nextInt(),m=in.nextInt(),ignore=in.nextInt();float[] ray=new float[6];for(int i=0;i<6;i++)ray[i]=in.nextFloat();float max=in.nextFloat();
            float[] bodies=new float[n*13];for(int i=0;i<bodies.length;i++)bodies[i]=in.nextFloat();
            int[] types=new int[m];float[] shapes=new float[m*10];for(int i=0;i<m;i++){types[i]=in.nextInt();for(int j=0;j<10;j++)shapes[i*10+j]=in.nextFloat();}
            NativeSphereWorld.WorldRayHit h=NativeSphereWorld.raycastWorld(bodies,types,shapes,null,null,ray,max,ignore);
            float[] rays=new float[7];System.arraycopy(ray,0,rays,0,6);rays[6]=max;
            NativeSphereWorld.WorldRayHit bh=NativeSphereWorld.raycastWorldBatch(bodies,types,shapes,null,null,rays,new int[]{ignore})[0];
            check((h==null)==(bh==null));
            if(h!=null) {check(h.kind==bh.kind && h.index==bh.index && h.triangle==bh.triangle && h.distance==bh.distance);
                check(Arrays.equals(h.point,bh.point) && Arrays.equals(h.normal,bh.normal));}
            if(h==null)System.out.println("0");
            else {StringBuilder out=new StringBuilder().append("1 ").append(h.kind).append(' ').append(h.index).append(' ').append(h.triangle).append(' ').append(h.distance).append(' ');
                for(float v:h.point)out.append(v).append(' ');for(float v:h.normal)out.append(v).append(' ');System.out.println(out.toString());}
        }
        in.close();
    }
}

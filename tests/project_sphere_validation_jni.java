import com.astraforge.engine.core.*;
import java.util.Arrays;

class ProjectSphereValidationJniTest {
    static void check(boolean ok) {if(!ok)throw new AssertionError();}
    static void invalid(Entity[] e,float[] b,int[] t,float[] s,float[] m,Entity[] statics) {
        try {new ProjectSpherePhysics(e,b,t,s,m,statics);throw new AssertionError();}
        catch(IllegalArgumentException expected) {}
    }
    public static void main(String[] args) {
        Entity one=new Entity(),two=new Entity();
        Entity[] entities={one},staticEntities={two};
        float[] bodies={1,3,0,0,0,0,0,0,0,.5f,1,.2f,.5f};
        int[] types={0};float[] shapes={0,-5,0,0,0,0,1,1,1,1},materials={.2f,.5f};
        float[] bodyCopy=bodies.clone(),shapeCopy=shapes.clone(),matrixBefore=one.modelMatrix.m.clone();
        invalid(entities,null,types,shapes,materials,staticEntities);
        invalid(new Entity[129],new float[129*13],types,shapes,materials,staticEntities);
        invalid(entities,bodies,new int[129],new float[1290],new float[258],staticEntities);
        invalid(new Entity[]{one,one},new float[26],types,shapes,materials,staticEntities);
        invalid(entities,bodies,types,shapes,materials,new Entity[]{one});
        invalid(entities,bodies,types,shapes,materials,new Entity[]{two,two});
        float[] twoShapes=new float[20];System.arraycopy(shapes,0,twoShapes,0,10);System.arraycopy(shapes,0,twoShapes,10,10);
        invalid(entities,bodies,new int[]{0,0},twoShapes,new float[]{.2f,.5f,.2f,.5f},new Entity[]{two,two});
        invalid(entities,bodies,new int[]{3},shapes,materials,staticEntities);
        float[] bad=bodies.clone();bad[9]=Float.NaN;invalid(entities,bad,types,shapes,materials,staticEntities);
        bad=bodies.clone();bad[3]=Float.POSITIVE_INFINITY;invalid(entities,bad,types,shapes,materials,staticEntities);
        bad=bodies.clone();bad[10]=0;bad[3]=1;invalid(entities,bad,types,shapes,materials,staticEntities);
        bad=bodies.clone();bad[0]=2e9f;invalid(entities,bad,types,shapes,materials,staticEntities);
        bad=shapes.clone();bad[6]=0;invalid(entities,bodies,types,bad,materials,staticEntities);
        invalid(entities,bodies,types,shapes,new float[]{Float.NaN,.5f},staticEntities);
        invalid(entities,bodies,types,shapes,new float[]{1.1f,.5f},staticEntities);
        invalid(entities,bodies,types,shapes,new float[]{.2f,Float.POSITIVE_INFINITY},staticEntities);
        check(Arrays.equals(one.modelMatrix.m,matrixBefore) && Arrays.equals(bodies,bodyCopy) && Arrays.equals(shapes,shapeCopy));
        ProjectSpherePhysics physics=new ProjectSpherePhysics(entities,bodies,types,shapes,materials,staticEntities);
        bodies[0]=99;shapes[0]=99;materials[0]=1; // constructor owns independent copies
        physics.advance(0);check(one.modelMatrix.m[12]==1 && one.modelMatrix.m[13]==3);
        NativeSphereWorld.WorldRayHit hit=physics.raycast(new float[]{1,10,0,0,-1,0},20,-1);
        check(hit!=null && physics.entityForHit(hit)==one && Math.abs(hit.distance-6.5)<1e-5);
        ProjectSpherePhysics empty=new ProjectSpherePhysics(new Entity[0],new float[0],new int[0],new float[0],new float[0]);empty.advance(0);
        System.out.println("ProjectSpherePhysics constructor: bounded, atomic validation and copied inputs OK");
    }
}

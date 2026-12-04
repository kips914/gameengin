package com.astraforge.engine.core;

/** Experimental fixed-step exported-scene adapter. Requires the native core. */
public final class ProjectSpherePhysics {
    private final Entity[] entities, staticEntities;
    private final float[] bodies, shapes, materials;
    private final int[] types;
    private final float[][] matrices;
    private final float[] config={0,-9.81f,0,.5f};
    private double accumulator;
    private static final float FIXED_STEP=1.0f/120.0f;
    public ProjectSpherePhysics(Entity[] entities,float[] bodies,int[] types,float[] shapes,float[] materials) {
        this(entities,bodies,types,shapes,materials,new Entity[0]);
    }
    public ProjectSpherePhysics(Entity[] entities,float[] bodies,int[] types,float[] shapes,float[] materials,Entity[] staticEntities) {
        if(entities==null || staticEntities==null || bodies==null || types==null || shapes==null || materials==null ||
           entities.length>128 || types.length>128 || bodies.length!=entities.length*13 || shapes.length!=types.length*10 || materials.length!=types.length*2 || staticEntities.length>types.length)
            throw new IllegalArgumentException("Invalid project sphere physics inputs");
        this.entities=entities.clone();this.staticEntities=staticEntities.clone();this.bodies=bodies.clone();this.types=types.clone();this.shapes=shapes.clone();this.materials=materials.clone();
        for(int i=0;i<entities.length;i++) {
            if(entities[i]==null)throw new IllegalArgumentException("Null physics entity");
            for(int j=0;j<i;j++)if(entities[i]==entities[j])throw new IllegalArgumentException("Duplicate physics entity");
        }
        for(int i=0;i<staticEntities.length;i++) {
            if(staticEntities[i]==null || owns(staticEntities[i]))throw new IllegalArgumentException("Invalid static physics entity");
            for(int j=0;j<i;j++)if(staticEntities[i]==staticEntities[j])throw new IllegalArgumentException("Duplicate static physics entity");
        }
        for(int i=0;i<types.length;i++) {
            float restitution=this.materials[2*i],friction=this.materials[2*i+1];
            if(this.types[i]<0 || this.types[i]>2 || Float.isNaN(restitution) || Float.isNaN(friction) ||
               restitution<0 || restitution>1 || friction<0 || friction>2)
                throw new IllegalArgumentException("Invalid project collider or material");
        }
        // An empty batch validates the whole copied world without stepping it or
        // touching entity matrices. This requires the matching native library.
        NativeSphereWorld.raycastWorldBatch(this.bodies,this.types,this.shapes,null,null,new float[0],new int[0]);
        matrices=new float[entities.length][16];
        for(int i=0;i<entities.length;i++)System.arraycopy(entities[i].modelMatrix.m,0,matrices[i],0,16);
    }
    // Identity comparison: one owner per rendered dynamic project entity.
    boolean owns(Entity entity) {
        for(Entity e:entities)if(e==entity)return true;
        return false;
    }
    boolean ownsStatic(Entity entity) {
        for(Entity e:staticEntities)if(e==entity)return true;
        return false;
    }
    /** Read the last completed physics state. Call on the owning engine/GL thread,
     * never concurrently with advance. Body indices and colliders use the same
     * ordering as the constructor arrays. Script has a separate bounded query API. */
    public NativeSphereWorld.WorldRayHit raycast(float[] ray,float maxDistance,int ignoreBody) {
        return NativeSphereWorld.raycastWorld(bodies,types,shapes,null,null,ray,maxDistance,ignoreBody);
    }
    /** Entity corresponding to a hit, or null for the implicit floor, an
     * unmapped static, null, or an out-of-range result. */
    public Entity entityForHit(NativeSphereWorld.WorldRayHit hit) {
        if(hit==null || hit.index<0)return null;
        if(hit.kind==NativeSphereWorld.HIT_BODY)return hit.index<entities.length?entities[hit.index]:null;
        if(hit.kind==NativeSphereWorld.HIT_STATIC)return hit.index<staticEntities.length?staticEntities[hit.index]:null;
        return null;
    }
    // Map by identity, not Entity.id: native scene uses parent-first indices.
    // Unrepresented bodies/extra colliders (e.g. the floor) remain unmapped.
    private static int[] nodeMap(Entity[] physicsEntities,int count,Entity[] nodes) {
        int[] result=new int[count];
        for(int i=0;i<count;i++) {
            result[i]=-1;
            if(i<physicsEntities.length)for(int j=0;j<nodes.length;j++)
                if(physicsEntities[i]==nodes[j]) {result[i]=j;break;}
        }
        return result;
    }
    int[] bodyNodes(Entity[] nodes) {return nodeMap(entities,entities.length,nodes);}
    int[] staticNodes(Entity[] nodes) {return nodeMap(staticEntities,types.length,nodes);}
    // Invoked after the physics step by the project binding on the GL thread.
    void advanceScripts(NativeSceneRuntime runtime,double dt,int[] bodyNodes,int[] staticNodes) {
        runtime.tickWithPhysics(dt,bodies,types,shapes,bodyNodes,staticNodes);
    }
    public void advance(double dt) {
        if(Double.isNaN(dt)||Double.isInfinite(dt)||dt<0)throw new IllegalArgumentException("Invalid frame interval");
        accumulator+=Math.min(dt,.25);int steps=0;
        while(accumulator>=FIXED_STEP && steps<8) {
            NativeSphereWorld.step(bodies,config,4,types,shapes,null,null,materials,FIXED_STEP);
            accumulator-=FIXED_STEP;steps++;
        }
        if(accumulator>=FIXED_STEP)accumulator%=FIXED_STEP;
        for(int i=0;i<entities.length;i++) {
            float[] matrix=matrices[i];matrix[12]=bodies[i*13];matrix[13]=bodies[i*13+1];matrix[14]=bodies[i*13+2];
            entities[i].setStaticProjectMatrix(matrix);
        }
    }
}

package com.astraforge.engine.core;

/**
 * Programmatic bridge from a started NativeSceneRuntime to renderer entities.
 * Use only on the runtime's owning GL thread. Entities must be distinct, part
 * of the engine scene, and have no demo RigidBody. Do not concurrently mutate
 * the entities or close the runtime while this binding is installed.
 */
public final class NativeSceneBinding implements AutoCloseable {
    private final NativeSceneRuntime runtime;
    private final Entity[] entities;
    private final float[] matrix=new float[16];
    private final boolean[] physicsOwned, physicsProtected;
    private final boolean projectManaged;
    private ProjectSpherePhysics mappedPhysics;
    private int[] bodyNodes,staticNodes;
    public NativeSceneBinding(NativeSceneRuntime runtime,Entity[] entities) {
        this(runtime,entities,null,null,false);
    }
    // Project scene only: dynamic physics nodes are never overwritten by this binding.
    NativeSceneBinding(NativeSceneRuntime runtime,Entity[] entities,boolean[] physicsOwned,boolean[] physicsProtected) {
        this(runtime,entities,physicsOwned,physicsProtected,true);
    }
    private NativeSceneBinding(NativeSceneRuntime runtime,Entity[] entities,boolean[] physicsOwned,boolean[] physicsProtected,boolean projectManaged) {
        if(runtime==null||entities==null||(physicsOwned!=null&&physicsOwned.length!=entities.length)||(physicsProtected!=null&&physicsProtected.length!=entities.length))throw new IllegalArgumentException("Missing runtime or entities");
        this.runtime=runtime;this.entities=entities.clone();this.physicsOwned=physicsOwned==null ? new boolean[entities.length] : physicsOwned.clone();
        this.physicsProtected=physicsProtected==null ? new boolean[entities.length] : physicsProtected.clone();this.projectManaged=projectManaged;
        if(runtime.matrices().length!=entities.length*16)throw new IllegalArgumentException("Runtime node count must match entities");
        validateEntities();
    }
    private void validateEntities() {
        for(int i=0;i<entities.length;i++) {
            if(entities[i]==null||entities[i].rigidBody!=null)throw new IllegalStateException("Bound entities must have no physics body");
            for(int j=0;j<i;j++)if(entities[i]==entities[j])throw new IllegalStateException("Duplicate bound entity");
        }
    }
    void validateScene(Scene scene) {
        validateEntities();
        for(Entity e:entities)if(!scene.entities.contains(e))throw new IllegalStateException("Bound entity is no longer in the scene");
    }
    void validatePhysics(ProjectSpherePhysics physics) {
        if(physics!=null && !projectManaged)throw new IllegalStateException("Programmatic scene binding cannot coexist with project physics");
        for(int i=0;i<entities.length;i++) {
            boolean owned=physics!=null && physics.owns(entities[i]);
            boolean stationary=physics!=null && physics.ownsStatic(entities[i]);
            if(owned!=physicsOwned[i] || (owned||stationary)!=physicsProtected[i])
                throw new IllegalStateException("Scene binding and project physics have conflicting transform ownership");
        }
    }
    /** Apply the current snapshot after checking the mapping. */
    public void apply() {
        validateEntities();float[] matrices=runtime.matrices();
        if(matrices.length!=entities.length*16)throw new IllegalStateException("Runtime node count changed");
        for(int i=0;i<entities.length;i++) if(!physicsOwned[i]) {System.arraycopy(matrices,i*16,matrix,0,16);entities[i].setStaticProjectMatrix(matrix);}
    }
    /** Advances scripts and animation, then commits a full world-matrix snapshot. */
    public void advance(double dt) {advance(dt,null);}
    void advance(double dt,ProjectSpherePhysics physics) {
        validateEntities();validatePhysics(physics);
        if(physics==null) {mappedPhysics=null;bodyNodes=null;staticNodes=null;runtime.tick(dt);}
        else {
            if(mappedPhysics!=physics) {bodyNodes=physics.bodyNodes(entities);staticNodes=physics.staticNodes(entities);mappedPhysics=physics;}
            physics.advanceScripts(runtime,dt,bodyNodes,staticNodes);
        }
        apply();
    }
    public void close() {runtime.close();}
}

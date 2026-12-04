package com.astraforge.engine.core;

/** Exported project adapter. start/close and all JNI calls belong to the GL thread. */
public final class ProjectScriptScene {
    private final ProjectAnimation.Node[] nodes;
    private final ProjectScriptLoader.Script[] scripts;
    private final Entity[] entities;
    private final boolean[] dynamicNodes, physicsNodes;
    private NativeSceneRuntime runtime;
    private int reportedMask;
    private String lastDisabledMessage="";
    public ProjectScriptScene(ProjectAnimation.Node[] nodes,ProjectScriptLoader.Script[] scripts,Entity[] entities) {
        this(nodes,scripts,entities,null,null);
    }
    public ProjectScriptScene(ProjectAnimation.Node[] nodes,ProjectScriptLoader.Script[] scripts,Entity[] entities,
                              boolean[] physicsNodes,boolean[] dynamicNodes) {
        if(nodes==null||scripts==null||entities==null||nodes.length!=entities.length||scripts.length<1||scripts.length>16 ||
           (physicsNodes!=null && physicsNodes.length!=nodes.length) || (dynamicNodes!=null && dynamicNodes.length!=nodes.length))
            throw new IllegalArgumentException("Invalid scripted scene");
        boolean[] physics=physicsNodes==null ? new boolean[nodes.length] : physicsNodes.clone();
        this.dynamicNodes=dynamicNodes==null ? new boolean[nodes.length] : dynamicNodes.clone();this.physicsNodes=physics;
        for(int i=0;i<nodes.length;i++) {
            if(nodes[i]==null || (this.dynamicNodes[i]&&!physics[i]))throw new IllegalArgumentException("Invalid physics node mapping");
            if(physics[i] && (nodes[i].parent!=-1||nodes[i].keys.length!=0))throw new IllegalArgumentException("Physics nodes must be unanimated roots");
            if(nodes[i].parent>=0 && (nodes[i].parent>=i || physics[nodes[i].parent]))throw new IllegalArgumentException("Physics nodes cannot have children");
        }
        for(ProjectScriptLoader.Script s:scripts)if(s==null||s.node<0||s.node>=nodes.length||physics[s.node])
            throw new IllegalArgumentException("Script cannot own a physics node");
        this.nodes=nodes;this.scripts=scripts;this.entities=entities.clone();
    }
    public void start(AstraEngine engine) {
        if(runtime!=null)throw new IllegalStateException("Script scene already started");
        NativeSceneRuntime created=new NativeSceneRuntime();
        try {
            for(int i=0;i<nodes.length;i++) {
                ProjectAnimation.Node n=nodes[i];float[] transform=new float[9];
                System.arraycopy(n.position,0,transform,0,3);System.arraycopy(n.rotation,0,transform,3,3);System.arraycopy(n.scale,0,transform,6,3);
                int index;
                if(n.keys.length==0)index=created.addNode(n.parent,transform);
                else {
                    double[] times=new double[n.keys.length];float[] keys=new float[n.keys.length*9];
                    for(int k=0;k<n.keys.length;k++) {ProjectAnimation.Key key=n.keys[k];times[k]=key.time;
                        System.arraycopy(key.position,0,keys,k*9,3);System.arraycopy(key.rotation,0,keys,k*9+3,3);System.arraycopy(key.scale,0,keys,k*9+6,3);}
                    index=created.addAnimatedNode(n.parent,transform,n.duration,n.loop,times,keys);
                }
                if(index!=i)throw new IllegalStateException("Unexpected script node index");
            }
            for(int i=0;i<scripts.length;i++) {
                ProjectScriptLoader.Script script=scripts[i];int status=created.addScript(script.node,script.source);
                if(status!=NativeSceneRuntime.SCRIPT_OK)throw new IllegalStateException("Script "+(i+1)+" on object "+(script.node+1)+" failed to load: "+NativeSceneRuntime.statusDescription(status));
            }
            created.start();NativeSceneBinding next=new NativeSceneBinding(created,entities,dynamicNodes,physicsNodes);engine.installNativeSceneBinding(next);
            runtime=created;reportedMask=0;lastDisabledMessage="";
        } catch(RuntimeException ex) {created.close();throw ex;}
        catch(Error ex) {created.close();throw ex;}
    }
    public int newlyDisabled() {
        if(runtime==null)return 0;
        int added=0;
        for(int i=0;i<scripts.length;i++) {
            int[] result=runtime.scriptResult(i);int bit=1<<i;
            if(result[2]==0 && (reportedMask&bit)==0) {
                reportedMask|=bit;added++;
                if(added==1)lastDisabledMessage="Script "+(i+1)+" on object "+(result[0]+1)+" disabled: "+NativeSceneRuntime.statusDescription(result[1]);
            }
        }
        return added;
    }
    public String lastDisabledMessage() {return lastDisabledMessage;}
    public void close(AstraEngine engine) {
        if(runtime!=null) {engine.clearNativeSceneBinding();runtime=null;}
    }
    public boolean isStarted() {return runtime!=null;}
}

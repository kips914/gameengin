package com.astraforge.engine.core;

/** Portable evaluator; nodes must be ordered parent-first. No Android dependencies. */
public final class ProjectAnimation {
    public static final class Key {
        public final double time;
        public final float[] position, rotation, scale;
        public Key(double t, float[] p, float[] r, float[] s) { time=t; position=p; rotation=r; scale=s; }
    }
    public static final class Node {
        public final int parent;
        public final float[] position, rotation, scale;
        public final double duration;
        public final boolean loop;
        public final Key[] keys;
        public Node(int parent, float[] p, float[] r, float[] s, double duration, boolean loop, Key[] keys) {
            this.parent=parent; position=p; rotation=r; scale=s; this.duration=duration; this.loop=loop; this.keys=keys;
        }
    }
    private final Node[] nodes;
    public final float[][] world;
    private double time;
    private final NativeSceneAnimation nativeCore;
    private final float[] local=new float[16], p=new float[3], r=new float[3], s=new float[3];
    public ProjectAnimation(Node[] nodes) { this(nodes,false); }
    public ProjectAnimation(Node[] nodes, boolean useNativeCore) {
        this.nodes=nodes; world=new float[nodes.length][16];
        nativeCore=useNativeCore ? new NativeSceneAnimation(nodes) : null;
        update(0);
    }
    public void update(double dt) {
        if (Double.isNaN(dt) || Double.isInfinite(dt) || dt<0 || Double.isInfinite(time+dt)) return;
        time+=dt;
        if (nativeCore != null) { nativeCore.evaluate(time,world); return; }
        for (int i=0;i<nodes.length;++i) {
            Node n=nodes[i]; Key a=null,b=null; double alpha=0;
            if (n.keys.length>0) {
                double t=n.loop ? time%n.duration : Math.min(time,n.duration);
                int k=0; while(k<n.keys.length-2 && t>n.keys[k+1].time) ++k;
                a=n.keys[k];b=n.keys[k+1];alpha=Math.max(0,Math.min(1,(t-a.time)/(b.time-a.time)));
            }
            for (int j=0;j<3;++j) {
                p[j]=n.position[j]+(a!=null ? (float)(a.position[j]+(b.position[j]-a.position[j])*alpha) : 0);
                r[j]=n.rotation[j]+(a!=null ? (float)(a.rotation[j]+(b.rotation[j]-a.rotation[j])*alpha) : 0);
                s[j]=n.scale[j]*(a!=null ? (float)(a.scale[j]+(b.scale[j]-a.scale[j])*alpha) : 1);
            }
            double cx=Math.cos(Math.toRadians(r[0])),sx=Math.sin(Math.toRadians(r[0]));
            double cy=Math.cos(Math.toRadians(r[1])),sy=Math.sin(Math.toRadians(r[1]));
            double cz=Math.cos(Math.toRadians(r[2])),sz=Math.sin(Math.toRadians(r[2]));
            local[0]=(float)(cy*cz*s[0]);local[1]=(float)(cy*sz*s[0]);local[2]=(float)(-sy*s[0]);local[3]=0;
            local[4]=(float)((sx*sy*cz-cx*sz)*s[1]);local[5]=(float)((sx*sy*sz+cx*cz)*s[1]);local[6]=(float)(sx*cy*s[1]);local[7]=0;
            local[8]=(float)((cx*sy*cz+sx*sz)*s[2]);local[9]=(float)((cx*sy*sz-sx*cz)*s[2]);local[10]=(float)(cx*cy*s[2]);local[11]=0;
            local[12]=p[0];local[13]=p[1];local[14]=p[2];local[15]=1;
            if(n.parent<0) System.arraycopy(local,0,world[i],0,16);
            else for(int c=0;c<4;++c) for(int row=0;row<4;++row) {
                float sum=0;for(int k=0;k<4;++k) sum+=world[n.parent][k*4+row]*local[c*4+k];
                world[i][c*4+row]=sum;
            }
        }
    }
}

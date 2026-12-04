package com.astraforge.engine.tools;

import android.opengl.GLES30;

/** EXT_disjoint_timer_query on an ES 3 context. A 64-bit hardware counter is
 * required; Java's unsigned-32 result is accepted only when not saturated.
 * Per the extension, GetQueryObjectuiv clamps values that exceed uint32. */
public final class GlesGpuTimerBackend implements GpuQueryTimer.Backend {
    private static final int TIME_ELAPSED_EXT=0x88BF, GPU_DISJOINT_EXT=0x8FBB;
    private static final int QUERY_COUNTER_BITS=0x8864, CURRENT_QUERY=0x8865;
    private static final int QUERY_RESULT=0x8866, QUERY_RESULT_AVAILABLE=0x8867;
    private final int[] value=new int[1];
    private final boolean available;
    private int active;
    public GlesGpuTimerBackend() {
        int[] n=new int[1];GLES30.glGetIntegerv(GLES30.GL_NUM_EXTENSIONS,n,0);boolean found=false;
        if(n[0]>=0 && n[0]<=4096)for(int i=0;i<n[0];i++) {
            if("GL_EXT_disjoint_timer_query".equals(GLES30.glGetStringi(GLES30.GL_EXTENSIONS,i))) {found=true;break;}
        }
        value[0]=0;
        if(found)GLES30.glGetQueryiv(TIME_ELAPSED_EXT,QUERY_COUNTER_BITS,value,0);
        available=found && value[0]>=64;
    }
    public boolean supported(){return available;}
    public boolean disjoint(){value[0]=1;GLES30.glGetIntegerv(GPU_DISJOINT_EXT,value,0);return value[0]!=0;}
    public int create(){value[0]=0;GLES30.glGenQueries(1,value,0);return value[0];}
    public void delete(int id){if(active==id)active=0;value[0]=id;GLES30.glDeleteQueries(1,value,0);}
    public boolean begin(int id){
        value[0]=-1;GLES30.glGetQueryiv(TIME_ELAPSED_EXT,CURRENT_QUERY,value,0);if(value[0]!=0)return false;
        GLES30.glBeginQuery(TIME_ELAPSED_EXT,id);
        value[0]=0;GLES30.glGetQueryiv(TIME_ELAPSED_EXT,CURRENT_QUERY,value,0);
        if(value[0]!=id)return false;active=id;return true;
    }
    public boolean end(){
        if(active==0)return false;
        value[0]=-1;GLES30.glGetQueryiv(TIME_ELAPSED_EXT,CURRENT_QUERY,value,0);
        if(value[0]!=active){active=0;return false;}
        GLES30.glEndQuery(TIME_ELAPSED_EXT);active=0;
        value[0]=-1;GLES30.glGetQueryiv(TIME_ELAPSED_EXT,CURRENT_QUERY,value,0);return value[0]==0;
    }
    public boolean ready(int id){value[0]=0;GLES30.glGetQueryObjectuiv(id,QUERY_RESULT_AVAILABLE,value,0);return value[0]!=0;}
    public long result(int id){value[0]=-1;GLES30.glGetQueryObjectuiv(id,QUERY_RESULT,value,0);return ((long)value[0])&0xffffffffL;}
}

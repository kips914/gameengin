package com.astraforge.engine.tools;

/** GL-thread-only non-blocking timer. Results may lag; -1 means unavailable. */
public final class GpuQueryTimer {
    public interface Backend {
        boolean supported();
        boolean disjoint();
        int create();
        void delete(int id);
        boolean begin(int id);
        boolean end();
        boolean ready(int id);
        /** Unsigned 32-bit nanoseconds; 0xffffffff means saturated. */
        long result(int id);
    }
    private static final int CAPACITY=4;
    private final Backend backend;
    private final int[] pending=new int[CAPACITY];
    private int count,active;
    private float lastMs=-1f;
    private boolean enabled,activeInvalid;
    public GpuQueryTimer(Backend backend) {
        this.backend=backend;enabled=backend!=null && backend.supported();
        if(enabled)backend.disjoint(); // clear any pre-existing disjoint event
    }
    private void discardPending() {
        for(int i=0;i<count;i++) backend.delete(pending[i]);
        count=0;lastMs=-1f;
        if(active!=0)activeInvalid=true;
    }
    public float poll() {
        if(!enabled)return -1f;
        if(backend.disjoint()){discardPending();return -1f;}
        float candidate=lastMs;
        while(count>0 && backend.ready(pending[0])) {
            int id=pending[0];long ns=backend.result(id);backend.delete(id);
            for(int i=1;i<count;i++)pending[i-1]=pending[i];count--;
            candidate=ns<0 || ns>=0xffffffffL ? -1f : (float)(ns/1000000.0);
        }
        // Disjoint is a latched event since the previous check, not a level.
        if(backend.disjoint()){discardPending();return -1f;}
        return lastMs=candidate;
    }
    public boolean begin() {
        if(!enabled||active!=0||count>=CAPACITY)return false;
        int id=backend.create();if(id==0)return false;
        if(!backend.begin(id)){backend.delete(id);return false;}
        active=id;activeInvalid=false;return true;
    }
    public void end() {
        if(!enabled||active==0)return;
        int id=active;active=0;
        if(backend.end()) {
            if(activeInvalid)backend.delete(id); else pending[count++]=id;
            activeInvalid=false;
        } else { backend.delete(id);discardPending();enabled=false; }
    }
    /** Call only while the original GL context is current. */
    public void close() {
        if(backend!=null) {
            if(active!=0){backend.end();backend.delete(active);active=0;}
            discardPending();
        }
        enabled=false;
    }
}

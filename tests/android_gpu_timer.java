import com.astraforge.engine.tools.GpuQueryTimer;
public class android_gpu_timer {
    static void check(boolean v){if(!v)throw new AssertionError();}
    static class Backend implements GpuQueryTimer.Backend {
        boolean supported=true,disjoint=false,ready=false,begin=true,end=true;
        int serial=0,deletes=0,checks=0,disjointAt=-1;long ns=2500000;
        public boolean supported(){return supported;}
        public boolean disjoint(){checks++;boolean v=disjoint||checks==disjointAt;disjoint=false;return v;}
        public int create(){return ++serial;}
        public void delete(int id){deletes++;}
        public boolean begin(int id){return begin;}
        public boolean end(){return end;}
        public boolean ready(int id){return ready;}
        public long result(int id){return ns;}
    }
    public static void main(String[] args){
        Backend b=new Backend();GpuQueryTimer t=new GpuQueryTimer(b);
        check(t.poll()==-1);check(t.begin());check(!t.begin());t.end();check(t.poll()==-1);
        b.ready=true;check(t.poll()==2.5f);check(b.deletes==1);
        b.ready=false;for(int i=0;i<4;i++){check(t.begin());t.end();}check(!t.begin());
        b.disjoint=true;check(t.poll()==-1);check(b.deletes==5);check(t.begin());t.end();
        b.ready=true;b.ns=0xffffffffL;check(t.poll()==-1);
        b.ns=2000000;check(t.begin());t.end();b.disjointAt=b.checks+2;check(t.poll()==-1);
        check(t.begin());int deleted=b.deletes;b.disjoint=true;check(t.poll()==-1);t.end();check(b.deletes==deleted+1);check(t.poll()==-1);
        b.begin=false;check(!t.begin());b.begin=true;b.end=false;check(t.begin());t.end();check(!t.begin());check(t.poll()==-1);t.close();
        Backend unsupported=new Backend();unsupported.supported=false;GpuQueryTimer u=new GpuQueryTimer(unsupported);check(!u.begin());check(u.poll()==-1);u.close();
        Backend open=new Backend();GpuQueryTimer o=new GpuQueryTimer(open);check(o.begin());o.close();check(open.deletes==1);check(!o.begin());
        System.out.println("Android async GPU timer state machine OK");
    }
}

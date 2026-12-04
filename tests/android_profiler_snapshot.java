import com.astraforge.engine.tools.EngineProfiler;
public class android_profiler_snapshot {
    static void check(boolean v){if(!v)throw new AssertionError();}
    public static void main(String[] args)throws Exception {
        EngineProfiler p=new EngineProfiler();EngineProfiler.Snapshot first=p.snapshot();
        check(!first.hasFrameSamples && first.physicsWallMs==-1 && first.processPssBytes==-1);
        p.recordMemory(1024,2048,4096);p.recordWork(2,3);p.recordGpu(4);p.recordFrame(1f/60,5,6,7,14,80,60);
        EngineProfiler.Snapshot s=p.snapshot();check(s!=first && first.threadCpuMs==-1 && first.drawCalls==0);
        check(s.threadCpuMs==2 && s.workWallMs==3 && s.gpuRenderMs==4 && s.physicsWallMs==5);
        check(s.javaHeapUsedBytes==1024 && s.nativeHeapAllocatedBytes==2048 && s.processPssBytes==4096 && s.drawCalls==7 && s.activeTriangles==14);
        p.recordWork(Float.NaN,-1);p.recordMemory(-1,-1,-1);p.recordFrame(0,0,0,0,0,0,0);
        check(p.snapshot()!=s && p.snapshot().threadCpuMs==-1 && p.snapshot().drawCalls==0 && !p.snapshot().hasFrameSamples);p.recordFrame(1f/60,2,3,1,2,1,1);
        check(p.snapshot().threadCpuMs==-1 && p.snapshot().processPssBytes==-1 && s.threadCpuMs==2);
        p.recordFrame(.01f,9,Float.NaN,1,2,1,1);check(p.snapshot().physicsWallMs>=0);
        p.recordFrame(.01f,Float.NaN,4,1,2,1,1);check(p.snapshot().physicsWallMs==-1 && p.customTechCpuMs==4);
        final EngineProfiler parallel=new EngineProfiler();
        Thread writer=new Thread(new Runnable(){public void run(){for(int i=1;i<=50000;i++){
            parallel.recordWork(i,i*2);parallel.recordMemory(i,i*2,i*3);parallel.recordFrame(.01f,1,1,i,i*2,1,1);
        }}});writer.start();
        while(writer.isAlive()){
            EngineProfiler.Snapshot sample=parallel.snapshot();
            if(sample.drawCalls>0){check(sample.activeTriangles==sample.drawCalls*2);check(sample.threadCpuMs==sample.drawCalls);
                check(sample.workWallMs==sample.drawCalls*2);check(sample.javaHeapUsedBytes==sample.drawCalls);check(sample.processPssBytes==sample.drawCalls*3);}
        }
        writer.join();check(parallel.snapshot().drawCalls==50000);
        System.out.println("Android profiler immutable snapshot, memory and cross-thread publication OK");
    }
}

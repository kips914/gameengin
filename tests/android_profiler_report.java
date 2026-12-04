import com.astraforge.engine.tools.EngineProfiler;
import com.astraforge.engine.tools.ProfilerReport;
import java.util.Locale;
public class android_profiler_report {
    public static void main(String[] args) {
        Locale.setDefault(Locale.GERMANY);
        EngineProfiler p=new EngineProfiler();
        System.out.println(ProfilerReport.toJson(p.snapshot()));
        p.recordWork(1.25f,2.5f);p.recordGpu(3.5f);p.recordMemory(1024,2048,4096);
        p.recordFrame(.3f,4.5f,0,7,14,800,600);
        System.out.println(ProfilerReport.toJson(p.snapshot()));
        p.recordWork(Float.NaN,-1);p.recordMemory(Long.MAX_VALUE,-1,-1);p.recordFrame(2,Float.NaN,0,-1,-1,-1,-1);
        System.out.println(ProfilerReport.toJson(p.snapshot()));
    }
}

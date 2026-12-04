import com.astraforge.engine.core.NativeSceneRuntime;
import com.astraforge.engine.core.ProjectThreadRelease;
import java.util.concurrent.*;

class ProjectThreadReleaseTest {
    static void check(boolean value){if(!value)throw new AssertionError();}
    public static void main(String[] args) throws Exception {
        final ExecutorService gl=Executors.newSingleThreadExecutor();
        final NativeSceneRuntime[] scene=new NativeSceneRuntime[1];
        try {
            gl.submit(new Runnable(){public void run(){scene[0]=new NativeSceneRuntime();}}).get();
            ProjectThreadRelease.close(new ProjectThreadRelease.Dispatcher(){public void post(Runnable task){gl.execute(task);}},
                new Runnable(){public void run(){scene[0].close();}},2000);
            // Closing on the owner allows a fresh owner thread to create another scene.
            NativeSceneRuntime replacement=new NativeSceneRuntime();replacement.close();
            try {ProjectThreadRelease.close(new ProjectThreadRelease.Dispatcher(){public void post(Runnable task){}},new Runnable(){public void run(){}},5);throw new AssertionError();}
            catch(IllegalStateException expected){check(expected.getMessage().contains("Timed out"));}
            try {ProjectThreadRelease.close(new ProjectThreadRelease.Dispatcher(){public void post(Runnable task){task.run();}},new Runnable(){public void run(){throw new IllegalArgumentException("failed");}},100);throw new AssertionError();}
            catch(IllegalStateException expected){check(expected.getCause() instanceof IllegalArgumentException);}
            Thread.currentThread().interrupt();
            try {ProjectThreadRelease.close(new ProjectThreadRelease.Dispatcher(){public void post(Runnable task){}},new Runnable(){public void run(){}},100);throw new AssertionError();}
            catch(IllegalStateException expected){check(Thread.currentThread().isInterrupted());}
            finally {Thread.interrupted();}
            System.out.println("Owner-thread scene cleanup, timeout, interruption and exception propagation OK");
        } finally {gl.shutdownNow();gl.awaitTermination(2,TimeUnit.SECONDS);}
    }
}

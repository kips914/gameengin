package com.astraforge.engine.core;

import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;

/** Waits a bounded time for owner-thread cleanup before a GL thread is detached. */
public final class ProjectThreadRelease {
    public interface Dispatcher {void post(Runnable task);}
    private ProjectThreadRelease() {}
    public static void close(Dispatcher dispatcher,final Runnable release,long timeoutMillis) {
        if(dispatcher==null || release==null || timeoutMillis<1)throw new IllegalArgumentException("Invalid thread release request");
        final CountDownLatch complete=new CountDownLatch(1);
        final Throwable[] failure=new Throwable[1];
        dispatcher.post(new Runnable(){public void run(){
            try {release.run();} catch(RuntimeException ex) {failure[0]=ex;} catch(Error ex) {failure[0]=ex;}
            finally {complete.countDown();}
        }});
        try {
            if(!complete.await(timeoutMillis,TimeUnit.MILLISECONDS))throw new IllegalStateException("Timed out waiting for GL-thread script cleanup");
        } catch(InterruptedException ex) {
            Thread.currentThread().interrupt();throw new IllegalStateException("Interrupted waiting for GL-thread script cleanup",ex);
        }
        if(failure[0]!=null)throw new IllegalStateException("GL-thread script cleanup failed",failure[0]);
    }
}

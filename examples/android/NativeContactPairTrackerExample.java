package com.astraforge.example;
import com.astraforge.engine.core.NativeSphereWorld;
import com.astraforge.engine.core.ContactPairTracker;

/** Standalone fixed-step example; these transitions do not reach scene scripts. */
public final class NativeContactPairTrackerExample {
    private NativeContactPairTrackerExample() {}
    public static int demo() {
        float[] body={0,3,0,0,0,0,0,0,0,.5f,1,0,.5f},config={0,0,0,.5f};
        int[] types={0};float[] floor={0,-.5f,0,0,0,0,1,5,.5f,5};
        int[] pairs=new int[NativeSphereWorld.MAX_CONTACT_EVENTS*4],summary=new int[2];
        float[] geometry=new float[NativeSphereWorld.MAX_CONTACT_EVENTS*7];
        int[] transitions=new int[ContactPairTracker.MAX_TRANSITIONS*4],written=new int[1];
        ContactPairTracker tracker=new ContactPairTracker();
        if(tracker.seed(new int[0],0,0,1,1,0)!=ContactPairTracker.Status.OK)throw new IllegalStateException();
        int total=0;
        for(int frame=0;frame<3;frame++) {
            body[1]=frame<2?.49f:3;body[3]=body[4]=body[5]=0;
            NativeSphereWorld.stepWithContacts(body,config,4,types,floor,null,null,null,1f/120f,pairs,geometry,summary);
            ContactPairTracker.Status status=tracker.update(pairs,summary[0],summary[1],1,1,frame+1,transitions,written);
            if(status==ContactPairTracker.Status.INCOMPLETE)throw new IllegalStateException("Reseed from a complete step after truncation");
            if(status!=ContactPairTracker.Status.OK)throw new IllegalStateException(status.toString());
            total+=written[0]; // begin, stay, end; inspect transitions in a real application
        }
        return total;
    }
}

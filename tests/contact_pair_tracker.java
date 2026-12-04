import com.astraforge.engine.core.ContactPairTracker;
import java.io.*;
import java.util.*;
class ContactPairTrackerTest {
    static void check(boolean ok) {if(!ok)throw new AssertionError();}
    static void checks() {
        ContactPairTracker t=new ContactPairTracker();int[] w={99},out=new int[2048];
        int[] first={0,0,1,-1,1,0,1,-1},next={1,0,1,-1,1,1,0,-1};
        check(t.update(first,2,2,2,2,1,out,w)==ContactPairTracker.Status.NOT_READY && w[0]==99);
        check(t.seed(first,2,2,2,2,0)==ContactPairTracker.Status.OK);
        check(t.update(next,2,2,2,2,1,new int[8],w)==ContactPairTracker.Status.OUTPUT_TOO_SMALL && w[0]==99);
        check(t.update(next,2,2,2,2,1,out,w)==ContactPairTracker.Status.OK && w[0]==3);
        check(out[0]==1 && out[1]==1 && out[2]==0 && out[3]==1);
        check(out[4]==0 && out[5]==1 && out[6]==1 && out[7]==0);
        check(out[8]==2 && out[9]==0 && out[10]==0 && out[11]==1);
        int[] duplicate={1,0,1,-1,1,0,1,-1};w[0]=88;out[0]=42;
        check(t.update(duplicate,2,2,2,2,2,out,w)==ContactPairTracker.Status.INVALID && t.isSeeded() && w[0]==88 && out[0]==42);
        check(t.update(null,1,1,2,2,2,out,w)==ContactPairTracker.Status.INVALID);
        check(t.update(new int[]{0,1,0,-1},1,1,2,2,2,out,w)==ContactPairTracker.Status.INVALID);
        check(t.update(new int[]{1,0,2,-1},1,1,2,2,2,out,w)==ContactPairTracker.Status.INVALID);
        check(t.update(new int[]{2,0,0,-1},1,1,2,2,2,out,w)==ContactPairTracker.Status.INVALID);
        check(t.update(new int[3],1,1,2,2,2,out,w)==ContactPairTracker.Status.INVALID);
        check(t.update(next,2,1,2,2,2,out,w)==ContactPairTracker.Status.INVALID);
        check(t.update(next,2,2,3,2,2,out,w)==ContactPairTracker.Status.INVALID);
        check(t.update(next,2,2,2,2,2,next,w)==ContactPairTracker.Status.INVALID);
        check(t.update(next,2,2,2,2,2,out,w)==ContactPairTracker.Status.OK && w[0]==2 && out[0]==1 && out[4]==1);
        check(t.update(next,1,2,2,2,3,out,w)==ContactPairTracker.Status.INCOMPLETE && !t.isSeeded());
        check(t.update(next,2,2,2,2,4,out,w)==ContactPairTracker.Status.NOT_READY);
        check(t.seed(next,2,2,2,2,4)==ContactPairTracker.Status.OK);
        int[] empty={};check(t.update(empty,0,0,2,2,5,out,w)==ContactPairTracker.Status.OK && w[0]==2 && out[0]==2 && out[4]==2);
        check(t.update(empty,0,0,2,2,6,empty,w)==ContactPairTracker.Status.INVALID); // aliasing
        check(t.update(empty,0,0,2,2,6,new int[0],w)==ContactPairTracker.Status.OK && w[0]==0);
        t.reset();check(t.seed(empty,0,0,0,0,0)==ContactPairTracker.Status.OK);
        check(t.update(empty,0,1,0,0,1,out,w)==ContactPairTracker.Status.INVALID && t.isSeeded());
        t.reset();int[] old=new int[1024],fresh=new int[1024];
        for(int i=0;i<256;i++){old[i*4]=fresh[i*4]=1;old[i*4+1]=i/128;fresh[i*4+1]=2+i/128;old[i*4+2]=fresh[i*4+2]=i%128;old[i*4+3]=fresh[i*4+3]=-1;}
        check(t.seed(old,256,256,4,128,0)==ContactPairTracker.Status.OK);
        check(t.update(fresh,256,256,4,128,1,new int[511*4],w)==ContactPairTracker.Status.OUTPUT_TOO_SMALL);
        check(t.update(fresh,256,256,4,128,1,out,w)==ContactPairTracker.Status.OK && w[0]==512 && out[255*4]==0 && out[256*4]==2 && out[511*4+3]==127);
        w[0]=77;out[0]=42;
        check(t.update(fresh,256,256,4,128,3,out,w)==ContactPairTracker.Status.GAP && !t.isSeeded() && w[0]==77 && out[0]==42);
        check(t.seed(fresh,256,256,4,128,3)==ContactPairTracker.Status.OK);
        check(t.update(fresh,256,256,4,128,3,out,w)==ContactPairTracker.Status.GAP && !t.isSeeded());
        check(t.seed(fresh,256,256,4,128,Long.MAX_VALUE)==ContactPairTracker.Status.OK);
        check(t.update(fresh,256,256,4,128,0,out,w)==ContactPairTracker.Status.GAP && !t.isSeeded());
        check(t.seed(fresh,256,256,4,128,-1)==ContactPairTracker.Status.INVALID);
    }
    public static void main(String[] args) throws Exception {
        checks();Scanner in=new Scanner(new BufferedInputStream(new FileInputStream(args[0])));int steps=in.nextInt();ContactPairTracker t=new ContactPairTracker();
        for(int s=0;s<steps;s++) {
            int count=in.nextInt(),total=in.nextInt(),capacity=in.nextInt();long step=in.nextLong();int[] input=new int[count*4];
            for(int i=0;i<count;i++){input[i*4]=in.nextInt();input[i*4+1]=in.nextInt();input[i*4+2]=in.nextInt();input[i*4+3]=-1;}
            int[] out=new int[capacity*4],written={999};
            ContactPairTracker.Status status=t.isSeeded()?t.update(input,count,total,32,16,step,out,written):t.seed(input,count,total,32,16,step);
            StringBuilder line=new StringBuilder().append(status.ordinal()).append(' ').append(t.isSeeded()?1:0).append(' ');
            if(status==ContactPairTracker.Status.OK && written[0]!=999)for(int i=0;i<written[0]*4;i++)line.append(out[i]).append(' ');
            System.out.println(line.toString());
        }
        in.close();
    }
}

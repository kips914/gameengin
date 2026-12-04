package com.astraforge.engine.core;

/** Tracks complete fixed-step observations, not manifolds or exact final contacts.
 * Stable array indices are the caller's responsibility. Not thread-safe. */
public final class ContactPairTracker {
    public static final int MAX_PAIRS=256, MAX_TRANSITIONS=512;
    public static final int BEGIN=0, STAY=1, END=2;
    public enum Status { OK, INVALID, NOT_READY, INCOMPLETE, OUTPUT_TOO_SMALL, GAP }
    private final boolean[] previousBits=new boolean[32768], scratchBits=new boolean[32768];
    private final int[] staged=new int[MAX_TRANSITIONS*4];
    // Each stored pair: kind, body, other. Triangle is not part of pair identity.
    private final int[] previous=new int[MAX_PAIRS*3];
    private int previousCount, bodies, statics;
    private long lastStep;
    private boolean seeded;
    public void reset() {java.util.Arrays.fill(previousBits,false);previousCount=0;bodies=statics=0;lastStep=0;seeded=false;}
    public boolean isSeeded() {return seeded;}
    private static int key(int kind,int body,int other) {return body*256+(kind==0?other:128+other);}
    private static boolean parse(int[] input,int count,int total,int bodyCount,int staticCount,boolean[] bits) {
        if(bodyCount<0||bodyCount>128||staticCount<0||staticCount>128||count<0||count>MAX_PAIRS||
           total<count||input==null||input.length<count*4)return false;
        if(total>bodyCount*(bodyCount-1)/2+bodyCount*staticCount)return false;
        for(int i=0;i<count;i++) {
            int kind=input[i*4],body=input[i*4+1],other=input[i*4+2];
            if(body<0||body>=bodyCount||other<0||
               (kind==0 ? other<=body||other>=bodyCount : kind==1 ? other>=staticCount : true))return false;
            int k=key(kind,body,other);if(bits[k])return false;bits[k]=true;
        }
        return true;
    }
    /** Record an initial complete snapshot without emitting synthetic begin events. */
    public Status seed(int[] input,int count,int total,int bodyCount,int staticCount,long step) {
        if(seeded||step<0)return Status.INVALID;
        java.util.Arrays.fill(scratchBits,false);
        if(!parse(input,count,total,bodyCount,staticCount,scratchBits))return Status.INVALID;
        if(count!=total)return Status.INCOMPLETE;
        save(input,count,scratchBits);bodies=bodyCount;statics=staticCount;lastStep=step;seeded=true;return Status.OK;
    }
    private void save(int[] input,int count,boolean[] bits) {
        System.arraycopy(bits,0,previousBits,0,bits.length);previousCount=count;
        for(int i=0;i<count;i++)System.arraycopy(input,i*4,previous,i*3,3);
    }
    /** Output is [phase, kind, body, other] per transition. written[0] is set on
     * success only. Do not alias arrays or mutate them concurrently. Incomplete
     * input or a step-number gap clears the tracker; seed again. A small output
     * can be retried with the same step before the next physics step. */
    public Status update(int[] input,int count,int total,int bodyCount,int staticCount,long step,int[] output,int[] written) {
        if(!seeded)return Status.NOT_READY;
        if(bodyCount!=bodies||staticCount!=statics||step<0)return Status.INVALID;
        if(lastStep==Long.MAX_VALUE || step!=lastStep+1) {reset();return Status.GAP;}
        java.util.Arrays.fill(scratchBits,false);
        if(!parse(input,count,total,bodyCount,staticCount,scratchBits))return Status.INVALID;
        if(count!=total) {reset();return Status.INCOMPLETE;}
        if(output==null||written==null||written.length<1||output==input||output==written||input==written||output.length%4!=0)return Status.INVALID;
        int n=0;
        for(int i=0;i<count;i++) {
            int kind=input[i*4],body=input[i*4+1],other=input[i*4+2],k=key(kind,body,other),j=n++*4;
            staged[j]=previousBits[k]?STAY:BEGIN;staged[j+1]=kind;staged[j+2]=body;staged[j+3]=other;
        }
        for(int i=0;i<previousCount;i++) {
            int kind=previous[i*3],body=previous[i*3+1],other=previous[i*3+2];
            if(!scratchBits[key(kind,body,other)]) {int j=n++*4;staged[j]=END;staged[j+1]=kind;staged[j+2]=body;staged[j+3]=other;}
        }
        if(output.length/4<n)return Status.OUTPUT_TOO_SMALL;
        System.arraycopy(staged,0,output,0,n*4);written[0]=n;save(input,count,scratchBits);lastStep=step;return Status.OK;
    }
}

package com.astraforge.engine.core;

import android.content.Context;
import java.io.BufferedInputStream;
import java.io.DataInputStream;
import java.io.IOException;

/** Bounded generated scene animation data (AFA1, big endian). */
public final class ProjectAnimationLoader {
    private ProjectAnimationLoader() {}
    public static ProjectAnimation.Node[] load(Context context) {
        if(context==null)throw new IllegalArgumentException("Missing project assets context");
        try {
            DataInputStream input=new DataInputStream(new BufferedInputStream(context.getAssets().open("astraproject/animation.bin")));
            try {return read(input);} finally {input.close();}
        } catch(IOException e) {throw new IllegalStateException("Cannot load project animation",e);}
    }
    private static boolean finite(double n) {return !Double.isNaN(n) && !Double.isInfinite(n);}
    private static float[] vector(DataInputStream in,float min,float max) throws IOException {
        float[] v=new float[3];
        for(int i=0;i<3;i++) {
            v[i]=in.readFloat();
            if(!finite(v[i]) || v[i]<min || v[i]>max)throw new IOException("Invalid animation vector");
        }
        return v;
    }
    public static ProjectAnimation.Node[] read(DataInputStream in) throws IOException {
        if(in.readInt()!=0x41464131)throw new IOException("Invalid animation header");
        int count=in.readInt();
        if(count<1||count>256)throw new IOException("Invalid animation node count");
        ProjectAnimation.Node[] nodes=new ProjectAnimation.Node[count];
        for(int i=0;i<count;i++) {
            int parent=in.readInt();if(parent< -1 || parent>=i)throw new IOException("Invalid animation hierarchy");
            float[] p=vector(in,-1000,1000),r=vector(in,-36000,36000),s=vector(in,.01f,100);
            double duration=in.readDouble();int loop=in.readUnsignedByte(), n=in.readInt();
            if(loop>1 || n<0 || n>64 || n==1 || !finite(duration) ||
               (n==0 ? (duration!=0 || loop!=0) : (duration<.05 || duration>600)))throw new IOException("Invalid animation clip");
            ProjectAnimation.Key[] keys=new ProjectAnimation.Key[n];double previous=-1;
            for(int j=0;j<n;j++) {
                double t=in.readDouble();
                if(!finite(t)||t<0||t>duration||t<=previous)throw new IOException("Invalid animation key time");
                previous=t;
                keys[j]=new ProjectAnimation.Key(t,vector(in,-1000,1000),vector(in,-36000,36000),vector(in,.01f,100));
            }
            if(n>0 && (keys[0].time!=0 || keys[n-1].time!=duration))throw new IOException("Invalid animation endpoints");
            nodes[i]=new ProjectAnimation.Node(parent,p,r,s,duration,loop==1,keys);
        }
        if(in.read()!=-1)throw new IOException("Unexpected animation data");
        return nodes;
    }
}

package com.astraforge.engine.graphics;

import android.content.Context;
import java.io.BufferedInputStream;
import java.io.DataInputStream;
import java.io.IOException;

/** Validated, generated project mesh; byte order is big endian. */
public final class ProjectMeshLoader {
    private ProjectMeshLoader() {}
    public static Mesh load(Context context,int index) {
        if(context==null||index<0||index>=8)throw new IllegalArgumentException("Invalid project mesh index");
        return loadAsset(context,"astraproject/mesh"+index+".bin");
    }
    /** Generated project primitive at Web's highest geometry detail. */
    public static Mesh loadPrimitive(Context context,int shape) {
        if(context==null||shape<0||shape>=6)throw new IllegalArgumentException("Invalid project primitive index");
        return loadAsset(context,"astraproject/primitive"+shape+".bin");
    }
    private static Mesh loadAsset(Context context,String path) {
        try {
            DataInputStream in=new DataInputStream(new BufferedInputStream(context.getAssets().open(path)));
            try { return read(in); } finally { in.close(); }
        } catch(IOException e) { throw new IllegalStateException("Cannot load project mesh",e); }
    }
    public static Mesh read(DataInputStream in) throws IOException {
        if(in.readInt()!=0x41464d31)throw new IOException("Invalid project mesh header");
        int count=in.readInt(),indexCount=in.readInt();
        if(count<1||count>100000||indexCount<3||indexCount>150000||indexCount%3!=0)throw new IOException("Invalid project mesh size");
        float[] vertices=new float[count*8];
        for(int i=0;i<vertices.length;i++){float f=in.readFloat();if(Float.isNaN(f)||Float.isInfinite(f))throw new IOException("Invalid mesh vertex");vertices[i]=f;}
        int[] indices=new int[indexCount];
        for(int i=0;i<indexCount;i++){int n=in.readInt();if(n<0||n>=count)throw new IOException("Invalid mesh index");indices[i]=n;}
        if(in.read()!=-1)throw new IOException("Unexpected project mesh data");
        int[] wire=new int[Math.min(indexCount/3,10000)*6];
        for(int i=0;i<wire.length/6;i++){
            int a=indices[3*i],b=indices[3*i+1],c=indices[3*i+2];
            wire[6*i]=a;wire[6*i+1]=b;wire[6*i+2]=b;wire[6*i+3]=c;wire[6*i+4]=c;wire[6*i+5]=a;
        }
        return new Mesh(vertices,indices,wire);
    }
}

package com.astraforge.engine.core;

import android.content.Context;
import java.io.BufferedInputStream;
import java.io.DataInputStream;
import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.charset.CharacterCodingException;
import java.nio.charset.Charset;
import java.nio.charset.CodingErrorAction;

/** Bounded ASF1 records; source remains data until the user has consented. */
public final class ProjectScriptLoader {
    private ProjectScriptLoader() {}
    public static final class Script {
        public final int node; public final byte[] source;
        Script(int node,byte[] source) {this.node=node;this.source=source;}
    }
    public static Script[] load(Context context,int nodeCount) {
        if(context==null)throw new IllegalArgumentException("Missing project assets context");
        try {
            DataInputStream in=new DataInputStream(new BufferedInputStream(context.getAssets().open("astraproject/scripts.bin")));
            try {return read(in,nodeCount);} finally {in.close();}
        } catch(IOException ex) {throw new IllegalStateException("Cannot load project scripts",ex);}
    }
    public static Script[] read(DataInputStream in,int nodeCount) throws IOException {
        if(nodeCount<1||nodeCount>256||in.readInt()!=0x41534631)throw new IOException("Invalid script header");
        int count=in.readInt();if(count<1||count>16)throw new IOException("Invalid script count");
        Script[] scripts=new Script[count]; boolean[] used=new boolean[nodeCount];int total=0;
        for(int i=0;i<count;i++) {
            int node=in.readInt(),length=in.readInt();
            if(node<0||node>=nodeCount||used[node]||length<1||length>65536||length>262144-total)
                throw new IOException("Invalid script record");
            used[node]=true;total+=length;byte[] bytes=new byte[length];in.readFully(bytes);
            for(byte b:bytes)if(b==0)throw new IOException("NUL in script");
            try {Charset.forName("UTF-8").newDecoder().onMalformedInput(CodingErrorAction.REPORT)
                .onUnmappableCharacter(CodingErrorAction.REPORT).decode(ByteBuffer.wrap(bytes));}
            catch(CharacterCodingException ex) {throw new IOException("Invalid script UTF-8",ex);}
            scripts[i]=new Script(node,bytes);
        }
        if(in.read()!=-1)throw new IOException("Unexpected script data");
        return scripts;
    }
}

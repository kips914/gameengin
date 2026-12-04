package com.astraforge.engine.graphics;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.opengl.GLES30;
import android.opengl.GLUtils;
import java.io.IOException;
import java.io.InputStream;

/** A shared glTF base-color texture backed by a decoded bitmap for GL context recreation. */
public final class ProjectTexture {
    private final Bitmap bitmap;
    private final int wrapS,wrapT,minFilter,magFilter;
    private int textureId;
    private ProjectTexture(Bitmap bitmap,int wrapS,int wrapT,int minFilter,int magFilter) {
        this.bitmap=bitmap;this.wrapS=wrapS;this.wrapT=wrapT;this.minFilter=minFilter;this.magFilter=magFilter;
    }
    public static ProjectTexture load(Context context,int index,int width,int height,int wrapS,int wrapT,int minFilter,int magFilter) {
        if(context==null||index<0||index>=8||width<=0||height<=0||width>8192||height>8192||(long)width*height>16777216L)
            throw new IllegalArgumentException("Invalid project texture");
        BitmapFactory.Options options=new BitmapFactory.Options();options.inScaled=false;options.inPremultiplied=false;options.inPreferredConfig=Bitmap.Config.ARGB_8888;
        try {
            InputStream input=context.getAssets().open("astraproject/image"+index+".bin");Bitmap bitmap;
            try { bitmap=BitmapFactory.decodeStream(input,null,options); } finally {input.close();}
            if(bitmap==null||bitmap.getWidth()!=width||bitmap.getHeight()!=height) {
                if(bitmap!=null)bitmap.recycle();throw new IllegalStateException("Invalid project texture image");
            }
            return new ProjectTexture(bitmap,wrapS,wrapT,minFilter,magFilter);
        } catch(IOException e) {throw new IllegalStateException("Cannot load project texture",e);}
    }
    public void markContextLost() {textureId=0;}
    public void bind(int textureUnit) {
        GLES30.glActiveTexture(textureUnit);
        if(textureId==0) {
            int[] value=new int[1];GLES30.glGetIntegerv(GLES30.GL_MAX_TEXTURE_SIZE,value,0);
            if(bitmap.getWidth()>value[0]||bitmap.getHeight()>value[0])throw new IllegalStateException("Project texture exceeds GPU limits");
            for(int i=0;i<16 && GLES30.glGetError()!=GLES30.GL_NO_ERROR;i++) { }
            value[0]=0;GLES30.glGenTextures(1,value,0);textureId=value[0];
            if(textureId==0)throw new IllegalStateException("Cannot create project texture");
            GLES30.glBindTexture(GLES30.GL_TEXTURE_2D,textureId);
            int[] alignment=new int[1];GLES30.glGetIntegerv(GLES30.GL_UNPACK_ALIGNMENT,alignment,0);
            try {
                GLES30.glPixelStorei(GLES30.GL_UNPACK_ALIGNMENT,4);
                GLUtils.texImage2D(GLES30.GL_TEXTURE_2D,0,bitmap,0);
                GLES30.glTexParameteri(GLES30.GL_TEXTURE_2D,GLES30.GL_TEXTURE_WRAP_S,wrapS);
                GLES30.glTexParameteri(GLES30.GL_TEXTURE_2D,GLES30.GL_TEXTURE_WRAP_T,wrapT);
                GLES30.glTexParameteri(GLES30.GL_TEXTURE_2D,GLES30.GL_TEXTURE_MIN_FILTER,minFilter);
                GLES30.glTexParameteri(GLES30.GL_TEXTURE_2D,GLES30.GL_TEXTURE_MAG_FILTER,magFilter);
                if(minFilter>=9984)GLES30.glGenerateMipmap(GLES30.GL_TEXTURE_2D);
                if(GLES30.glGetError()!=GLES30.GL_NO_ERROR)throw new IllegalStateException("Cannot upload project texture");
            } catch(RuntimeException e) {
                GLES30.glDeleteTextures(1,value,0);textureId=0;throw e;
            } finally {GLES30.glPixelStorei(GLES30.GL_UNPACK_ALIGNMENT,alignment[0]);}
        } else GLES30.glBindTexture(GLES30.GL_TEXTURE_2D,textureId);
    }
}

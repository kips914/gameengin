package com.astraforge.engine.graphics;

import android.opengl.GLES30;

/**
 * Dynamic-Resolution Offscreen Framebuffer Object (FBO) for HyperOpt™ + CAS Post-Processing.
 * Renders 3D geometry at scaled internal resolution and upscales with Contrast Adaptive Sharpening.
 */
public final class OffscreenFBO {
    private int fboId = 0;
    private int colorTexId = 0;
    private int depthRboId = 0;
    public int width = 0;
    public int height = 0;

    public void markContextLost() {
        fboId = 0;
        colorTexId = 0;
        depthRboId = 0;
        width = 0;
        height = 0;
    }

    public void ensureSize(int targetW, int targetH) {
        targetW = Math.max(64, targetW);
        targetH = Math.max(64, targetH);
        if (fboId != 0 && width == targetW && height == targetH) {
            return;
        }
        release();
        width = targetW;
        height = targetH;

        int[] ids = new int[1];
        GLES30.glGenFramebuffers(1, ids, 0);
        fboId = ids[0];

        GLES30.glGenTextures(1, ids, 0);
        colorTexId = ids[0];
        GLES30.glBindTexture(GLES30.GL_TEXTURE_2D, colorTexId);
        GLES30.glTexImage2D(GLES30.GL_TEXTURE_2D, 0, GLES30.GL_RGBA8, width, height, 0,
            GLES30.GL_RGBA, GLES30.GL_UNSIGNED_BYTE, null);
        GLES30.glTexParameteri(GLES30.GL_TEXTURE_2D, GLES30.GL_TEXTURE_MIN_FILTER, GLES30.GL_LINEAR);
        GLES30.glTexParameteri(GLES30.GL_TEXTURE_2D, GLES30.GL_TEXTURE_MAG_FILTER, GLES30.GL_LINEAR);
        GLES30.glTexParameteri(GLES30.GL_TEXTURE_2D, GLES30.GL_TEXTURE_WRAP_S, GLES30.GL_CLAMP_TO_EDGE);
        GLES30.glTexParameteri(GLES30.GL_TEXTURE_2D, GLES30.GL_TEXTURE_WRAP_T, GLES30.GL_CLAMP_TO_EDGE);

        GLES30.glGenRenderbuffers(1, ids, 0);
        depthRboId = ids[0];
        GLES30.glBindRenderbuffer(GLES30.GL_RENDERBUFFER, depthRboId);
        GLES30.glRenderbufferStorage(GLES30.GL_RENDERBUFFER, GLES30.GL_DEPTH_COMPONENT24, width, height);

        GLES30.glBindFramebuffer(GLES30.GL_FRAMEBUFFER, fboId);
        GLES30.glFramebufferTexture2D(GLES30.GL_FRAMEBUFFER, GLES30.GL_COLOR_ATTACHMENT0, GLES30.GL_TEXTURE_2D, colorTexId, 0);
        GLES30.glFramebufferRenderbuffer(GLES30.GL_FRAMEBUFFER, GLES30.GL_DEPTH_ATTACHMENT, GLES30.GL_RENDERBUFFER, depthRboId);

        GLES30.glBindFramebuffer(GLES30.GL_FRAMEBUFFER, 0);
    }

    public void bind() {
        GLES30.glBindFramebuffer(GLES30.GL_FRAMEBUFFER, fboId);
        GLES30.glViewport(0, 0, width, height);
    }

    public void bindColorTexture(int unit) {
        GLES30.glActiveTexture(GLES30.GL_TEXTURE0 + unit);
        GLES30.glBindTexture(GLES30.GL_TEXTURE_2D, colorTexId);
    }

    public void release() {
        if (fboId != 0) {
            GLES30.glDeleteFramebuffers(1, new int[] { fboId }, 0);
            fboId = 0;
        }
        if (colorTexId != 0) {
            GLES30.glDeleteTextures(1, new int[] { colorTexId }, 0);
            colorTexId = 0;
        }
        if (depthRboId != 0) {
            GLES30.glDeleteRenderbuffers(1, new int[] { depthRboId }, 0);
            depthRboId = 0;
        }
    }
}

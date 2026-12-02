package com.astraforge.engine.graphics;

import android.opengl.GLES30;
import android.util.Log;
import com.astraforge.engine.math.Mat4;
import com.astraforge.engine.math.Vec3;
import java.util.HashMap;
import java.util.Map;

/**
 * OpenGL ES 3.0 Shader Program wrapper with cached uniform locations (zero string hash cost per frame).
 */
public final class ShaderProgram {
    private static final String TAG = "AstraShader";
    private int programId = 0;
    private final String vertexSrc;
    private final String fragmentSrc;
    private final Map<String, Integer> uniformCache = new HashMap<String, Integer>();

    public ShaderProgram(String vertexSrc, String fragmentSrc) {
        this.vertexSrc = vertexSrc;
        this.fragmentSrc = fragmentSrc;
    }

    public void markContextLost() {
        programId = 0;
        uniformCache.clear();
    }

    public void use() {
        if (programId == 0) {
            compileAndLink();
        }
        GLES30.glUseProgram(programId);
    }

    private void compileAndLink() {
        int vs = compileStage(GLES30.GL_VERTEX_SHADER, vertexSrc);
        int fs = compileStage(GLES30.GL_FRAGMENT_SHADER, fragmentSrc);
        programId = GLES30.glCreateProgram();
        GLES30.glAttachShader(programId, vs);
        GLES30.glAttachShader(programId, fs);
        GLES30.glLinkProgram(programId);

        int[] linkStatus = new int[1];
        GLES30.glGetProgramiv(programId, GLES30.GL_LINK_STATUS, linkStatus, 0);
        if (linkStatus[0] == 0) {
            String info = GLES30.glGetProgramInfoLog(programId);
            Log.e(TAG, "Shader link failed: " + info);
            GLES30.glDeleteProgram(programId);
            programId = 0;
        }
        GLES30.glDeleteShader(vs);
        GLES30.glDeleteShader(fs);
        uniformCache.clear();
    }

    private int compileStage(int type, String src) {
        int id = GLES30.glCreateShader(type);
        GLES30.glShaderSource(id, src);
        GLES30.glCompileShader(id);
        int[] status = new int[1];
        GLES30.glGetShaderiv(id, GLES30.GL_COMPILE_STATUS, status, 0);
        if (status[0] == 0) {
            String info = GLES30.glGetShaderInfoLog(id);
            Log.e(TAG, "Shader compile error: " + info);
        }
        return id;
    }

    public int loc(String name) {
        Integer cached = uniformCache.get(name);
        if (cached != null) return cached.intValue();
        int l = GLES30.glGetUniformLocation(programId, name);
        uniformCache.put(name, Integer.valueOf(l));
        return l;
    }

    public void setInt(String name, int val) {
        int l = loc(name);
        if (l >= 0) GLES30.glUniform1i(l, val);
    }

    public void setFloat(String name, float val) {
        int l = loc(name);
        if (l >= 0) GLES30.glUniform1f(l, val);
    }

    public void setVec2(String name, float x, float y) {
        int l = loc(name);
        if (l >= 0) GLES30.glUniform2f(l, x, y);
    }

    public void setVec3(String name, Vec3 v) {
        int l = loc(name);
        if (l >= 0) GLES30.glUniform3f(l, v.x, v.y, v.z);
    }

    public void setVec3(String name, float x, float y, float z) {
        int l = loc(name);
        if (l >= 0) GLES30.glUniform3f(l, x, y, z);
    }

    public void setVec4(String name, float x, float y, float z, float w) {
        int l = loc(name);
        if (l >= 0) GLES30.glUniform4f(l, x, y, z, w);
    }

    public void setVec4Array(String name, int count, float[] values) {
        int l = loc(name);
        if (l >= 0 && count > 0) GLES30.glUniform4fv(l, count, values, 0);
    }

    public void setMat4(String name, Mat4 mat) {
        int l = loc(name);
        if (l >= 0) GLES30.glUniformMatrix4fv(l, 1, false, mat.m, 0);
    }
}

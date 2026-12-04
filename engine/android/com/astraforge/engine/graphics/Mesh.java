package com.astraforge.engine.graphics;

import android.opengl.GLES30;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.FloatBuffer;
import java.nio.ShortBuffer;
import java.nio.IntBuffer;

/**
 * Hardware-accelerated OpenGL ES 3.0 VAO/VBO/IBO Mesh supporting VAO batching
 * (bind once -> draw N instances without driver VAO thrashing!).
 */
public final class Mesh {
    private int vaoId = 0;
    private int vboId = 0;
    private int iboId = 0;
    private int wireIboId = 0;

    public final int indexCount;
    public final int wireIndexCount;
    public final int triangleCount;
    private final FloatBuffer vertexBuffer;
    private final ShortBuffer indexBuffer;
    private final ShortBuffer wireBuffer;
    private final IntBuffer intIndexBuffer, intWireBuffer;
    private final boolean index32;
    private boolean uploaded = false;

    public Mesh(float[] interleavedVertices, short[] triangleIndices, short[] wireIndices) {
        this.index32=false; this.intIndexBuffer=null; this.intWireBuffer=null;
        this.indexCount = triangleIndices.length;
        this.triangleCount = triangleIndices.length / 3;
        this.wireIndexCount = wireIndices != null ? wireIndices.length : 0;

        ByteBuffer vb = ByteBuffer.allocateDirect(interleavedVertices.length * 4).order(ByteOrder.nativeOrder());
        this.vertexBuffer = vb.asFloatBuffer();
        this.vertexBuffer.put(interleavedVertices).position(0);

        ByteBuffer ib = ByteBuffer.allocateDirect(triangleIndices.length * 2).order(ByteOrder.nativeOrder());
        this.indexBuffer = ib.asShortBuffer();
        this.indexBuffer.put(triangleIndices).position(0);

        if (wireIndices != null && wireIndices.length > 0) {
            ByteBuffer wb = ByteBuffer.allocateDirect(wireIndices.length * 2).order(ByteOrder.nativeOrder());
            this.wireBuffer = wb.asShortBuffer();
            this.wireBuffer.put(wireIndices).position(0);
        } else {
            this.wireBuffer = null;
        }
    }

    /** 32-bit indices for project meshes exceeding the unsigned-short limit. */
    public Mesh(float[] vertices, int[] indices, int[] wires) {
        index32=true; indexBuffer=null; wireBuffer=null;
        indexCount=indices.length; triangleCount=indices.length/3; wireIndexCount=wires==null?0:wires.length;
        vertexBuffer=ByteBuffer.allocateDirect(vertices.length*4).order(ByteOrder.nativeOrder()).asFloatBuffer();
        vertexBuffer.put(vertices).position(0);
        intIndexBuffer=ByteBuffer.allocateDirect(indices.length*4).order(ByteOrder.nativeOrder()).asIntBuffer();
        intIndexBuffer.put(indices).position(0);
        if(wireIndexCount>0) {
            intWireBuffer=ByteBuffer.allocateDirect(wires.length*4).order(ByteOrder.nativeOrder()).asIntBuffer();
            intWireBuffer.put(wires).position(0);
        } else intWireBuffer=null;
    }

    public void ensureUploaded() {
        if (uploaded) return;
        int[] vaos = new int[1];
        int[] bufs = new int[3];
        GLES30.glGenVertexArrays(1, vaos, 0);
        GLES30.glGenBuffers(3, bufs, 0);
        vaoId = vaos[0];
        vboId = bufs[0];
        iboId = bufs[1];
        wireIboId = bufs[2];

        GLES30.glBindVertexArray(vaoId);

        GLES30.glBindBuffer(GLES30.GL_ARRAY_BUFFER, vboId);
        vertexBuffer.position(0);
        GLES30.glBufferData(GLES30.GL_ARRAY_BUFFER, vertexBuffer.capacity() * 4, vertexBuffer, GLES30.GL_STATIC_DRAW);

        int stride = 8 * 4;
        GLES30.glEnableVertexAttribArray(0);
        GLES30.glVertexAttribPointer(0, 3, GLES30.GL_FLOAT, false, stride, 0);
        GLES30.glEnableVertexAttribArray(1);
        GLES30.glVertexAttribPointer(1, 3, GLES30.GL_FLOAT, false, stride, 3 * 4);
        GLES30.glEnableVertexAttribArray(2);
        GLES30.glVertexAttribPointer(2, 2, GLES30.GL_FLOAT, false, stride, 6 * 4);

        GLES30.glBindBuffer(GLES30.GL_ELEMENT_ARRAY_BUFFER, iboId);
        if(index32) {
            intIndexBuffer.position(0);
            GLES30.glBufferData(GLES30.GL_ELEMENT_ARRAY_BUFFER, intIndexBuffer.capacity()*4, intIndexBuffer, GLES30.GL_STATIC_DRAW);
        } else {
            indexBuffer.position(0);
            GLES30.glBufferData(GLES30.GL_ELEMENT_ARRAY_BUFFER, indexBuffer.capacity()*2, indexBuffer, GLES30.GL_STATIC_DRAW);
        }

        if (wireIndexCount > 0) {
            GLES30.glBindBuffer(GLES30.GL_ELEMENT_ARRAY_BUFFER, wireIboId);
            if(index32) {
                intWireBuffer.position(0);
                GLES30.glBufferData(GLES30.GL_ELEMENT_ARRAY_BUFFER, intWireBuffer.capacity()*4, intWireBuffer, GLES30.GL_STATIC_DRAW);
            } else {
                wireBuffer.position(0);
                GLES30.glBufferData(GLES30.GL_ELEMENT_ARRAY_BUFFER, wireBuffer.capacity()*2, wireBuffer, GLES30.GL_STATIC_DRAW);
            }
            GLES30.glBindBuffer(GLES30.GL_ELEMENT_ARRAY_BUFFER, iboId);
        }

        GLES30.glBindVertexArray(0);
        uploaded = true;
    }

    public void markContextLost() {
        uploaded = false;
    }

    public void bindTrianglesVAO() {
        ensureUploaded();
        GLES30.glBindVertexArray(vaoId);
        GLES30.glBindBuffer(GLES30.GL_ELEMENT_ARRAY_BUFFER, iboId);
    }

    public void drawBoundTriangles() {
        GLES30.glDrawElements(GLES30.GL_TRIANGLES, indexCount, index32 ? GLES30.GL_UNSIGNED_INT : GLES30.GL_UNSIGNED_SHORT, 0);
    }

    public void drawTriangles() {
        bindTrianglesVAO();
        drawBoundTriangles();
        GLES30.glBindVertexArray(0);
    }

    public void drawWireframe() {
        ensureUploaded();
        if (wireIndexCount <= 0) return;
        GLES30.glBindVertexArray(vaoId);
        GLES30.glBindBuffer(GLES30.GL_ELEMENT_ARRAY_BUFFER, wireIboId);
        GLES30.glDrawElements(GLES30.GL_LINES, wireIndexCount, index32 ? GLES30.GL_UNSIGNED_INT : GLES30.GL_UNSIGNED_SHORT, 0);
        GLES30.glBindVertexArray(0);
    }
}

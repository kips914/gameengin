package com.astraforge.example;

import com.astraforge.engine.core.AstraEngine;
import com.astraforge.engine.core.Entity;
import com.astraforge.engine.core.NativeSceneBinding;
import com.astraforge.engine.core.NativeSceneRuntime;
import com.astraforge.engine.graphics.Material;
import java.io.UnsupportedEncodingException;

/** Call install and remove on the engine's GL thread, never on untrusted code. */
public final class NativeSceneExample {
    private NativeSceneExample() {}
    public static Entity install(AstraEngine engine) throws UnsupportedEncodingException {
        NativeSceneRuntime runtime=new NativeSceneRuntime();
        Entity entity=null;
        try {
            int node=runtime.addNode(-1,new float[]{0,0,0,0,0,0,1,1,1});
            int status=runtime.addScript(node,"function update(dt,self){self.x+=dt;}".getBytes("UTF-8"));
            if(status!=NativeSceneRuntime.SCRIPT_OK)throw new IllegalStateException("Script load failed: "+status);
            runtime.start();
            entity=new Entity(engine.scene.allocateId(),"Scripted",0,Material.createByPresetIndex(0));
            engine.scene.addEntity(entity);
            engine.installNativeSceneBinding(new NativeSceneBinding(runtime,new Entity[]{entity}));
            return entity;
        } catch(RuntimeException ex) {
            if(entity!=null)engine.scene.entities.remove(entity);
            runtime.close();throw ex;
        } catch(Error ex) {
            if(entity!=null)engine.scene.entities.remove(entity);
            runtime.close();throw ex;
        } catch(UnsupportedEncodingException ex) {
            if(entity!=null)engine.scene.entities.remove(entity);
            runtime.close();throw ex;
        }
    }
    public static void remove(AstraEngine engine,Entity entity) {
        engine.clearNativeSceneBinding();
        engine.scene.entities.remove(entity);
    }
}

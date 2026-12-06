import com.astraforge.engine.core.NativeSceneRuntime;
import com.astraforge.engine.core.NativeSceneBinding;
import com.astraforge.engine.core.Entity;
import com.astraforge.engine.core.AstraEngine;
import com.astraforge.example.NativeSceneExample;
import java.lang.reflect.*;
import java.util.Arrays;

class NativeSceneRuntimeJniTest {
    static void check(boolean ok) {if(!ok)throw new AssertionError();}
    static byte[] js(String source) throws Exception{return source.getBytes("UTF-8");}
    static void illegal(Runnable r) {try{r.run();throw new AssertionError();}catch(IllegalStateException expected){}}
    public static void main(String[] args) throws Exception {
        final NativeSceneRuntime scene=new NativeSceneRuntime();
        final Method tick=NativeSceneRuntime.class.getDeclaredMethod("tickNative",long.class,double.class);tick.setAccessible(true);
        Field h=NativeSceneRuntime.class.getDeclaredField("handle");h.setAccessible(true);final long handle=h.getLong(scene);
        illegal(new Runnable(){public void run(){scene.matrices();}});
        float[] n={1,0,0,0,0,0,1,1,1};check(scene.addNode(-1,n)==0);n[0]=2;check(scene.addNode(0,n)==1);
        check(scene.addScript(0,new byte[]{(byte)0xc0,(byte)0xaf})==NativeSceneRuntime.SCRIPT_INVALID_INPUT);
        check(scene.addScript(0,new byte[]{'x',0,'y'})==NativeSceneRuntime.SCRIPT_INVALID_INPUT);
        check(scene.addScript(0,js("function update("))==NativeSceneRuntime.SCRIPT_ERROR);
        check(scene.addScript(0,js("function update(dt,self){if(self.astra.version!==1||self.astra.nodeIndex!==0||Math.abs(self.astra.elapsedSeconds-dt-self.x/2+.5)>1e-9)throw 1;self.x+=2*dt;}"))==NativeSceneRuntime.SCRIPT_OK);
        check(scene.addScript(1,js("function update(dt,self){self.x=10;throw new Error('bad');}"))==NativeSceneRuntime.SCRIPT_OK);
        double[] times={0,1};float[] keys={0,0,0,0,0,0,1,1,1,2,0,0,0,0,0,1,1,1};
        n[0]=0;check(scene.addAnimatedNode(-1,n,1,false,times,keys)==2);
        keys[9]=100;times[1]=2; // JNI and runtime retain their own copy
        scene.start();check(scene.matrices().length==48);scene.tick(.25);
        check(Math.abs(scene.matrices()[44]-.5f)<.00001);
        check(Math.abs(scene.matrices()[28]-3.5f)<.00001);
        check(Arrays.equals(scene.scriptResult(1),new int[]{1,NativeSceneRuntime.SCRIPT_ERROR,0}));
        Entity[] entities={new Entity(),new Entity(),new Entity()};
        NativeSceneBinding binding=new NativeSceneBinding(scene,entities);binding.apply();check(Math.abs(entities[1].matrix[12]-3.5f)<.00001);
        binding.advance(.25);check(Math.abs(entities[1].matrix[12]-4)<.00001&&Math.abs(entities[2].matrix[12]-1)<.00001);
        try{new NativeSceneBinding(scene,new Entity[]{entities[0],entities[0],entities[2]});throw new AssertionError();}catch(IllegalStateException expected){}
        entities[2].rigidBody=new Object();try{binding.advance(.25);throw new AssertionError();}catch(IllegalStateException expected){}entities[2].rigidBody=null;
        try{scene.tick(Double.NaN);throw new AssertionError();}catch(IllegalArgumentException expected){}
        final boolean[] caught=new boolean[4];Thread t=new Thread(new Runnable(){public void run(){
            try{scene.tick(.1);}catch(IllegalStateException expected){caught[0]=true;}
            try{tick.invoke(null,handle,.1);}catch(InvocationTargetException expected){caught[1]=expected.getCause() instanceof IllegalStateException;}catch(Exception ignored){}
            try{new NativeSceneRuntime();}catch(IllegalStateException expected){caught[2]=true;}
            try{scene.close();}catch(IllegalStateException expected){caught[3]=true;}
        }});t.start();t.join();check(caught[0]&&caught[1]&&caught[2]&&caught[3]);
        NativeSceneRuntime[] others=new NativeSceneRuntime[7];for(int i=0;i<7;i++)others[i]=new NativeSceneRuntime();
        illegal(new Runnable(){public void run(){new NativeSceneRuntime();}});
        for(NativeSceneRuntime other:others)other.close();
        binding.close();scene.close();illegal(new Runnable(){public void run(){scene.tick(0);}});
        NativeSceneRuntime transforms=new NativeSceneRuntime();
        float[] root={1,0,0,0,0,0,1,1,1},child={2,0,0,0,0,0,1,1,1};
        transforms.addNode(-1,root);transforms.addNode(0,child);
        check(transforms.addScript(0,js("function update(dt,self){self.x=5;self.rotation.z=90;self.scale.x=2;}"))==NativeSceneRuntime.SCRIPT_OK);
        transforms.start();transforms.tick(.1);float[] transformed=transforms.matrices();
        check(Math.abs(transformed[28]-5)<1e-5 && Math.abs(transformed[29]-4)<1e-5);
        check(transforms.scriptResult(0)[2]==1);transforms.close();
        NativeSceneRuntime conversions=new NativeSceneRuntime();
        conversions.addNode(-1,root);conversions.addNode(0,child);
        check(conversions.addScript(0,js("function update(dt,self){self.x+=1;}"))==NativeSceneRuntime.SCRIPT_OK);
        check(conversions.addScript(1,js("let saved;function update(dt,self){let f=saved||self.worldToParent;saved=self.worldToParent;self.x=f(10,0,0).x;}"))==NativeSceneRuntime.SCRIPT_OK);
        conversions.start();conversions.tick(.1);check(conversions.matrices()[28]==11);
        conversions.tick(.1);check(conversions.matrices()[28]==11 && conversions.scriptResult(1)[2]==1);conversions.close();
        NativeSceneRuntime invalidTransform=new NativeSceneRuntime();invalidTransform.addNode(-1,root);
        check(invalidTransform.addScript(0,js("function update(dt,self){self.x=99;self.rotation.z=42;self.scale.x=0;}"))==NativeSceneRuntime.SCRIPT_OK);
        invalidTransform.start();invalidTransform.tick(.1);transformed=invalidTransform.matrices();
        check(transformed[12]==1 && transformed[0]==1 && transformed[5]==1 && invalidTransform.scriptResult(0)[2]==0);
        invalidTransform.close();
        NativeSceneRuntime replacement=new NativeSceneRuntime();
        try{tick.invoke(null,handle,0.);throw new AssertionError();}catch(InvocationTargetException expected){check(expected.getCause() instanceof IllegalStateException);}
        replacement.start();check(replacement.matrices().length==0);replacement.close();
        AstraEngine engine=new AstraEngine();Entity example=NativeSceneExample.install(engine);check(engine.scene.entities.contains(example));NativeSceneExample.remove(engine,example);check(engine.scene.entities.isEmpty());
        NativeSceneRuntime[] scenes={new NativeSceneRuntime(),new NativeSceneRuntime(),new NativeSceneRuntime(),new NativeSceneRuntime()};
        byte[] simple=js("function update(){}");float[] identity={0,0,0,0,0,0,1,1,1};
        for(int j=0;j<3;j++)for(int i=0;i<(j==0?10:11);i++){int index=scenes[j].addNode(-1,identity);check(scenes[j].addScript(index,simple)==NativeSceneRuntime.SCRIPT_OK);}
        scenes[3].addNode(-1,identity);try{scenes[3].addScript(0,simple);throw new AssertionError();}catch(IllegalStateException expected){}
        for(NativeSceneRuntime s:scenes)s.close();
    }
}

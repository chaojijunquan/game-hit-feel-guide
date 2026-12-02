from pathlib import Path
import numpy as np, matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.patches import Rectangle, FancyBboxPatch, Circle, Polygon
from PIL import Image, ImageDraw, ImageFont
plt.rcParams['font.family']='Noto Sans CJK SC'; plt.rcParams['axes.unicode_minus']=False
OUT=str((Path(__file__).resolve().parent.parent / "images")) + "/"
C=dict(blue="#2b5fd9",red="#d9482b",green="#1f9d76",gold="#e0a21a",gray="#888",dark="#222",purple="#7a4fd1")
def save(fig,n): fig.savefig(OUT+n,dpi=150,bbox_inches="tight",facecolor="white"); plt.close(fig)

# fig07 fix (table widths)
cols=["顿帧","震屏 trauma","粒子数","闪白","音效层","其他"]
rows=[("小：轻击/拾取/UI",["无 或 ≤1f","0.10–0.20","0–4","可无","tick 音","—"]),
("中：普通命中",["2–4f（≈35–70ms）","0.30–0.50","6–12","1–2f","2 层","击退 + 伤害数字"]),
("大：重击/暴击/Boss",["6–8f（≈100–133ms）","0.70–1.00","20–40","2–3f","3 层 + 压BGM","镜头微推 / 慢动作"])]
fig,ax=plt.subplots(figsize=(13,3.6)); ax.axis('off')
tab=ax.table(cellText=[r[1] for r in rows],rowLabels=[r[0] for r in rows],colLabels=cols,loc='center',cellLoc='center',colWidths=[.2,.13,.1,.08,.12,.17])
tab.auto_set_font_size(False); tab.set_fontsize(10); tab.scale(1,2.6)
for (i,j),c in tab.get_celld().items():
    if i==0: c.set_facecolor(C['blue']); c.set_text_props(color='w',weight='bold')
    elif i==1: c.set_facecolor("#eef3ff")
    elif i==2: c.set_facecolor("#fff4e0")
    elif i==3: c.set_facecolor("#ffe3de")
    if j==-1: c.set_width(.2)
ax.set_title("图7  反馈分级配方（经验建议：整合社区区间与帖子数值；须按游戏试玩调整）",fontsize=12)
save(fig,"fig07-feedback-tiers.png")

# fig09 fix
fig,ax=plt.subplots(figsize=(11,5.4)); ax.set_xlim(0,12); ax.set_ylim(-.3,5.2); ax.axis('off')
def box(x,y,w,h,t,c): ax.add_patch(FancyBboxPatch((x,y),w,h,boxstyle="round,pad=0.05",fc='white',ec=c,lw=2.4)); ax.text(x+w/2,y+h/2,t,ha='center',va='center',fontsize=9.5)
box(.2,1.9,2.2,1.2,"战斗层\n(判定/伤害)\n只发语义事件\nenemyHit / crit …",C['dark'])
box(3.4,1.6,2.4,1.8,"反馈导演\nFeedbackDirector\n按重要度分档\n频率限制/上限\n可访问性开关",C['red'])
ch=[("时间 HitStop",C['purple']),("镜头 Shake",C['green']),("视觉 闪白/粒子/残影",C['blue']),("音频 分层/压BGM",C['red']),("触觉 手柄震动",C['gray']),("UI 伤害数字",C['gold'])]
for y,(t,c) in zip([4.3,3.5,2.7,1.9,1.1,.3],ch):
    box(7.2,y,3.2,.6,t,c); ax.annotate("",xy=(7.2,y+.3),xytext=(5.8,2.5),arrowprops=dict(arrowstyle="->",color=c,lw=1.6))
ax.annotate("",xy=(3.4,2.5),xytext=(2.4,2.5),arrowprops=dict(arrowstyle="->",lw=2))
ax.set_title("图9  推荐架构：战斗层发事件，反馈导演分配通道（思路参考 PlumePHP 文章，自绘示意）",fontsize=11)
save(fig,"fig09-feedback-architecture.png")

# fig11 post hitstop tiers (numbers from post img1)
fig,ax=plt.subplots(figsize=(11,4.2))
tiers=[("轻击",2,2,C['blue'],"帖子：停顿 2 帧"),("重击",6,6,C['purple'],"帖子：压音留白 + 6 帧"),("终结技",8,10,C['red'],"帖子：8–10 帧 + 镜头微推")]
for i,(n,a,b,c,t) in enumerate(tiers):
    y=2-i
    ax.barh(y,a/60*1000,color=c,alpha=.9)
    if b>a: ax.barh(y,(b-a)/60*1000,left=a/60*1000,color=c,alpha=.4,hatch='//')
    lab=f"{a}f ≈ {a/60*1000:.0f}ms" if a==b else f"{a}–{b}f ≈ {a/60*1000:.0f}–{b/60*1000:.0f}ms"
    ax.text(b/60*1000+4,y,lab+"   "+t,va='center',fontsize=10)
ax.set_yticks([2,1,0]); ax.set_yticklabels([t[0] for t in tiers],fontsize=11); ax.set_xlim(0,330); ax.set_xlabel("毫秒（按 60fps 换算：1 帧 = 16.7ms）"); ax.grid(axis='x',alpha=.3)
ax.axvline(133,color=C['gray'],ls=':'); ax.text(135,2.45,"133ms ≈ 8f（gameskill.dev 5 层打击感实验室页面所列 HIT-STOP 值）",fontsize=8.5,color='#555')
ax.set_title("图11  帖子图1「分级顿帧」数值换算成毫秒（数值来自帖子；ms 为换算）",fontsize=12); save(fig,"fig11-post-tiered-hitstop.png")

# fig12 coyote + buffer (post img1: coyote 80-120ms ~5-7f)
t=np.linspace(0,.6,600); fig,axs=plt.subplots(1,2,figsize=(13,4.6))
ax=axs[0]; ax.set_title("土狼时间 Coyote Time：离开平台后 80–120ms（≈5–7f）仍可起跳\n(区间来自帖子图1)",fontsize=10)
ax.add_patch(Rectangle((0,-.3),3,.3,fc="#bbb")); ax.plot([0,0],[0,0],color='k')
x=np.linspace(3,7.2,100); ax.plot(x,0.0-1.6*((x-3)/4.2)**2*1.0+0.0,color=C['gray'],ls='--',label="仅下落（无土狼）")
xj=np.linspace(3.6,8.5,100); ax.plot(xj,1.2*np.sin(np.pi*(xj-3.6)/4.9)-0.15,color=C['green'],lw=2.5,label="土狼窗口内起跳 (√)")
ax.add_patch(Rectangle((3,-.55),.9,2.2,fc=C['gold'],alpha=.25)); ax.text(3.45,1.35,"80–120ms\n窗口",ha='center',fontsize=9)
ax.scatter([3],[0],color=C['red'],zorder=5); ax.text(2.9,.3,"离开边缘",ha='right',fontsize=9); ax.set_ylim(-1.8,1.8); ax.set_xlim(0,9); ax.axis('off'); ax.legend(loc='lower right',fontsize=8)
ax=axs[1]; ax.set_xlim(0,30); ax.set_ylim(-.5,3.5); ax.axis('off'); ax.set_title("输入预存 Input Buffering：收招/落地前按下，第 1 个可操作帧立刻顺出\n(机制来自原帖；缓冲窗口常见起步值 100–150ms)",fontsize=10)
ax.add_patch(Rectangle((0,2),12,.8,fc=C['gray'])); ax.text(6,2.4,"收招/落地前（不可操作）",ha='center',color='w',fontsize=9)
ax.add_patch(Rectangle((12,2),8,.8,fc=C['green'])); ax.text(16,2.4,"第1可操作帧 → 自动顺出",ha='center',color='w',fontsize=9)
ax.add_patch(Rectangle((8,.7),4,.7,fc=C['gold'])); ax.text(10,1.05,"提前按键(预存)",ha='center',fontsize=9)
ax.annotate("",xy=(12.2,2),xytext=(10,1.45),arrowprops=dict(arrowstyle="->",color=C['red'],lw=2)); ax.text(0,.3,"不吞键：输入被记住而不是丢弃",fontsize=9.5,color=C['red'])
fig.suptitle("图12  帖子图1「操作丝滑」两个机制示意",fontsize=13); fig.tight_layout(); save(fig,"fig12-coyote-and-buffer.png")

# fig13 pitch ladder (post img2: 连续拾取音阶 Do Re Mi Fa Sol 断连0.6s复位)
freqs=[261.63,293.66,329.63,349.23,392.00]; names=["Do","Re","Mi","Fa","Sol"]
fig,axs=plt.subplots(1,2,figsize=(12,4.2))
ax=axs[0]; ax.bar(names,freqs,color=[C['blue']]*4+[C['red']]); ax.set_ylim(200,420); ax.set_ylabel("频率 Hz（C 大调等程律：可查数值）")
for i,f in enumerate(freqs): ax.text(i,f+4,f"{f:.0f}",ha='center',fontsize=9)
ax.set_title("连续拾取音阶逐级上行（Do→Sol，帖子图2）",fontsize=10)
ax=axs[1]; ev=[0,.25,.5,.75,.95, 1.9,2.1]; step=[0,1,2,3,4,0,1]
ax.step(ev,step,where='post',color=C['green'],lw=2.5); ax.scatter(ev,step,color=C['red'],zorder=5)
ax.annotate("间隔 >0.6s → 复位",xy=(1.9,0),xytext=(1.0,.4),arrowprops=dict(arrowstyle="->"),fontsize=9)
ax.set_yticks(range(5)); ax.set_yticklabels(names); ax.set_xlabel("秒（拾取时间点为示例，0.6s 阈值来自帖子图2）"); ax.set_title("断连超过 0.6s 音阶复位",fontsize=10); ax.grid(alpha=.3)
fig.suptitle("图13  连续拾取音阶（频率为标准音阶；事件时间为示例）",fontsize=13); fig.tight_layout(); save(fig,"fig13-pitch-ladder.png")

# fig14 hitbox bias + last 10% (post img3)
fig,axs=plt.subplots(1,2,figsize=(12.5,4.6))
ax=axs[0]; ax.set_xlim(0,10); ax.set_ylim(0,6); ax.axis('off'); ax.set_title("判定框偏向玩家（帖子图3）",fontsize=10)
ax.add_patch(Rectangle((2.2,.8),3.6,4.2,fc="#e8eefc",ec='k')); ax.text(4,5.2,"模型外形",ha='center',fontsize=8)
ax.add_patch(Rectangle((2.8,1.4),2.4,3.0,fc='none',ec=C['blue'],lw=2.5)); ax.text(4,2.9,"受击框\n比外形小一圈",ha='center',color=C['blue'],fontsize=9.5)
ax.add_patch(Rectangle((5.8,2.6),.4,.4,fc='k')); ax.add_patch(Rectangle((6.2,2.5),2.4,.6,fc="#ddd",ec='k')); ax.text(7.4,3.3,"武器画面",ha='center',fontsize=8)
ax.add_patch(Rectangle((5.5,1.9),3.6,1.8,fc='none',ec=C['red'],lw=2.5,ls='--')); ax.text(7.3,1.6,"攻击框 比画面大一圈",ha='center',color=C['red'],fontsize=9.5)
ax=axs[1]; ax.set_xlim(0,100); ax.set_ylim(0,3); ax.axis('off'); ax.set_title("残血锁血保护：最后 10% 血量更厚（帖子图3：暗中减伤 40% 或触发一次 1 血锁血）",fontsize=10)
ax.add_patch(Rectangle((0,1.5),90,.8,fc="#dfe6ee",ec='k')); ax.text(45,1.9,"前 90% 血量：正常扣血",ha='center',fontsize=9)
ax.add_patch(Rectangle((90,1.5),10,.8,fc=C['red'],ec='k')); ax.text(95,1.9,"最后10%",ha='center',color='w',fontsize=8)
ax.annotate("暗中减伤 40%\n或 一次 1 血锁血",xy=(95,1.5),xytext=(70,.3),arrowprops=dict(arrowstyle="->",color=C['red']),fontsize=10,color=C['red'])
fig.suptitle("图14  暗箱偏袒两招（数值：减伤 40% / 最后 10% / 框大小关系均来自帖子图3）",fontsize=13); fig.tight_layout(); save(fig,"fig14-hitbox-and-lasthit.png")

# fig15 frame budget (post img4)
fig,ax=plt.subplots(figsize=(11,3.4))
seg=[("模拟",3,C['blue']),("绘制",4,"#4f86e6"),("后处理",4,C['green']),("特效",3,C['red']),("余量",2.6,"#ccc")]
x=0
for n,v,c in seg: ax.barh(1,v,left=x,color=c,ec='w'); ax.text(x+v/2,1,f"{n}\n{v}ms",ha='center',va='center',color='w' if n!="余量" else '#333',fontsize=9,weight='bold'); x+=v
ax.barh(0,16.6,color="#f0b3a6"); ax.barh(0,45-16.6,left=16.6,color=C['red']); ax.text(10,0,"正常帧",ha='center',va='center',fontsize=9); ax.text(30,0,"着色器现编 + GC 卡顿 >45ms",ha='center',va='center',color='w',fontsize=9,weight='bold')
ax.axvline(16.6,color='k',ls='--'); ax.text(16.8,1.55,"16.6ms (60fps)",fontsize=9)
ax.set_yticks([1,0]); ax.set_yticklabels(["预热+池化+预算切分","没预热/没对象池：首次放技能"]); ax.set_xlim(0,48); ax.set_xlabel("毫秒")
ax.set_title("图15  16.6ms 帧预算分配（数值全部来自帖子图4：模拟3/绘制4/后处理4/特效3/余量2.6；卡顿>45ms）",fontsize=10.5); save(fig,"fig15-frame-budget.png")

# fig16 hit low-pass + directional vignette (post img2: 0.2s low-pass; <25% desat + heartbeat)
t=np.linspace(-.2,1.0,500)
cut=np.where((t>=0)&(t<.2),800,np.where(t>=.2,800+(20000-800)*(1-np.exp(-(t-.2)*8)),20000))
fig,axs=plt.subplots(1,3,figsize=(14,4))
axs[0].plot(t,cut,color=C['purple'],lw=2.5); axs[0].set_yscale('log'); axs[0].axvspan(0,.2,color=C['gold'],alpha=.3); axs[0].text(.01,1200,"0.2s 低通闷住\n(时长来自帖子图2)",fontsize=9)
axs[0].set_title("挨打瞬间 BGM 低通（截止频率为示例值）",fontsize=10); axs[0].set_xlabel("秒（0=受击）"); axs[0].set_ylabel("低通截止 Hz（示例）")
hp=np.linspace(0,100,200); sat=np.clip((hp)/25,0,1)
axs[1].plot(hp,sat,color=C['red'],lw=2.5); axs[1].axvline(25,color=C['gray'],ls='--'); axs[1].set_xlim(100,0); axs[1].set_title("血量 <25%：画面褪色 + 心跳（阈值来自帖子图2；曲线为示例）",fontsize=9.5); axs[1].set_xlabel("血量 %"); axs[1].set_ylabel("画面饱和度（示例）")
ax=axs[2]; ax.set_xlim(0,10); ax.set_ylim(0,6); ax.axis('off'); ax.add_patch(Rectangle((.5,.5),9,5,fc="#dfe6ee",ec='k'))
for i in range(12): ax.add_patch(Rectangle((9.5-i*.12,.5),.12,5,fc=C['red'],alpha=.06+.05*(12-i)/12*2,ec='none'))
ax.annotate("",xy=(9.4,3),xytext=(7,3),arrowprops=dict(arrowstyle="->",lw=3,color=C['red'])); ax.text(4.5,3,"攻击来自右侧\n→ 右边缘渐亮",ha='center',fontsize=10)
ax.set_title("方向性受击提示（代替全屏红屏，帖子图2）",fontsize=10)
fig.suptitle("图16  受击与危险反馈（时长/阈值来自帖子；其余为示例）",fontsize=13); fig.tight_layout(); save(fig,"fig16-danger-feedback.png")
print('figs ok')

# ---------- GIFs ----------
W,H=480,270
def font(sz): return ImageFont.truetype("/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc",sz)
def gif_hit(path):
    frames=[]; stop=6; flash=2
    # sim: attacker moves forward over frames; hit at frame 12; hitstop 6 frames; knockback after
    TOT=60; hit_at=14; enemy_x0=330; shake=0; trauma=0
    sim_f=0; ax=100; ex=enemy_x0; ev=0; held=0; hit=False; hs=0; fl=0
    rng=np.random.default_rng(2); phase=rng.uniform(0,6.28,3)
    for f in range(TOT):
        # logic
        if hs>0: hs-=1; 
        else:
            sim_f+=1
            if sim_f<hit_at: ax+=9
            if sim_f==hit_at and not hit: hit=True; hs=stop; fl=flash; trauma=0.8; ev=0
            if hit and sim_f>hit_at: ev=max(ev-.9,0) if ev>0 else (14 if sim_f==hit_at+1 else ev); 
            if hit and sim_f==hit_at+1: ev=16
            if hit and sim_f>hit_at+1: ev*=0.88
            ex+=ev
        trauma=max(0,trauma-1/60*1.2); s=trauma**2
        ox=int(14*s*np.sin(f*1.9+phase[0])); oy=int(10*s*np.sin(f*2.3+phase[1]))
        im=Image.new("RGB",(W,H),"#f3efe4"); d=ImageDraw.Draw(im)
        d.rectangle((0+ox,200+oy,W+ox,H),fill="#cdbfa0")
        jit=(1 if (hs>0 and f%2) else -1 if hs>0 else 0)*2
        d.rectangle((ax-18+ox+jit,130+oy,ax+18+ox+jit,200+oy),fill="#d9482b"); d.ellipse((ax-14+ox+jit,100+oy,ax+14+ox+jit,128+oy),fill="#d9482b")
        d.line((ax+18+ox+jit,160+oy,ax+60+ox+jit,160+oy),fill="#222",width=6)
        col="white" if (fl>0) else "#3a6ea5"
        d.rectangle((ex-18+ox-jit,130+oy,ex+18+ox-jit,200+oy),fill=col,outline="#222"); d.ellipse((ex-14+ox-jit,100+oy,ex+14+ox-jit,128+oy),fill=col,outline="#222")
        if hit and 0<=sim_f-hit_at<=3 :
            cx,cy=ax+62+ox,160+oy
            for a in np.linspace(0,2*np.pi,9)[:-1]: d.line((cx,cy,cx+22*np.cos(a),cy+22*np.sin(a)),fill="#e0a21a",width=3)
        if fl>0 and hs==0: fl-=1
        if hs>0 and fl>0 and f%1==0: pass
        d.text((10,8),"命中序列演示（示意，慢放约0.4倍）",font=font(14),fill="#222")
        d.text((10,28),f"帧 {f:02d}   hitstop={stop}f   闪白={flash}f   {'【顿帧中】' if hs>0 else ''}",font=font(13),fill="#7a4fd1" if hs>0 else "#555")
        frames.append(im)
    frames[0].save(path,save_all=True,append_images=frames[1:],duration=40,loop=0,optimize=True)
gif_hit(OUT+"gif01-hit-sequence-demo.gif")

def gif_shake(path):
    frames=[]; trauma=0; hits={10:.4,40:.3,46:.3,80:.9}
    rng=np.random.default_rng(7); ph=rng.uniform(0,6.28,3); H2=300
    for f in range(130):
        if f in hits: trauma=min(1,trauma+hits[f])
        s=trauma**2
        ox=14*s*np.sin(f*1.1+ph[0])*1.0; oy=10*s*np.sin(f*1.7+ph[1]); rot=0.06*s*np.sin(f*0.9+ph[2])
        im=Image.new("RGB",(W,H2),"#f3efe4"); lay=Image.new("RGB",(W,H2),"#f3efe4"); d=ImageDraw.Draw(lay)
        for gx in range(0,W,40): d.line((gx,0,gx,H2),fill="#d8d1bd")
        for gy in range(0,H2,40): d.line((0,gy,W,gy),fill="#d8d1bd")
        d.rectangle((200,110,280,190),fill="#d9482b"); d.text((212,140),"目标",font=font(18),fill="white")
        lay=lay.rotate(np.degrees(rot),resample=Image.BICUBIC,translate=(ox,oy),fillcolor="#f3efe4")
        im.paste(lay); d=ImageDraw.Draw(im)
        # HUD (unshaken)
        d.rectangle((10,10,170,26),outline="#222"); d.rectangle((10,10,10+160*trauma,26),fill="#d9482b")
        d.text((10,30),f"trauma={trauma:.2f}  shake={s:.2f}",font=font(13),fill="#222")
        if f in hits: d.text((10,50),f"命中 +{hits[f]}",font=font(14),fill="#2b5fd9")
        d.text((10,H2-24),"trauma 屏幕震动演示（示意；HUD 不抖，画面抖）",font=font(12),fill="#555")
        frames.append(im); trauma=max(0,trauma-1/60*1.2*1.0)
    frames[0].save(path,save_all=True,append_images=frames[1:],duration=33,loop=0,optimize=True)
gif_shake(OUT+"gif02-trauma-shake-demo.gif")
print("gifs ok")

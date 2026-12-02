from pathlib import Path
import numpy as np, matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib import font_manager as fm
from matplotlib.patches import FancyBboxPatch, Rectangle, Circle, Polygon, FancyArrowPatch
plt.rcParams['font.family'] = 'Noto Sans CJK SC'
plt.rcParams['axes.unicode_minus'] = False
OUT = str((Path(__file__).resolve().parent.parent / "images")) + "/"
C = dict(blue="#2b5fd9", red="#d9482b", green="#1f9d76", gold="#e0a21a", gray="#888", dark="#222", purple="#7a4fd1")

def save(fig, name):
    fig.savefig(OUT+name, dpi=150, bbox_inches="tight", facecolor="white"); plt.close(fig)

# ---------- fig01 overview ----------
fig, ax = plt.subplots(figsize=(11,7)); ax.set_xlim(-6.8,6.8); ax.set_ylim(-4,4); ax.axis('off')
ax.add_patch(Circle((0,0),1.25,color=C['red'],alpha=.92)); ax.text(0,0,"一次命中\nHit Event",ha='center',va='center',color='w',fontsize=15,weight='bold')
items=[("视觉","闪白 · 命中特效 · 粒子碎块\n残影/刀光 · 形变(挤压拉伸)",C['blue']),
("时间","hitstop 顿帧 · 短暂慢动作\n(一次命中 = 一次停顿)",C['purple']),
("镜头","trauma 屏幕震动 · 微推/缩放\n(只动相机，不动碰撞体)",C['green']),
("物理","击退 · 受击硬直 · 浮空/击飞\n受击者阻尼晃动",C['gold']),
("音频","低频肉感 + 高频脆响分层\n前半拍压低 BGM · 受击低通",C['red']),
("输入与触觉","输入缓冲 · 手柄震动\n顿帧期间不吞键",C['gray']),
("UI 与信息","伤害数字 · 连击数 · 方向性受击提示\n(信息优先，不遮挡动作)",C['dark'])]
ang=np.linspace(np.pi/2, np.pi/2-2*np.pi, len(items), endpoint=False)
for (t,d,c),a in zip(items,ang):
    x,y=4.9*np.cos(a), 2.9*np.sin(a)
    ax.plot([1.25*np.cos(a),x*0.78],[1.25*np.sin(a),y*0.72],color=c,lw=2.5)
    ax.add_patch(FancyBboxPatch((x-1.6,y-0.55),3.2,1.1,boxstyle="round,pad=0.05",fc='white',ec=c,lw=2.5))
    ax.text(x,y+0.27,t,ha='center',va='center',fontsize=13,weight='bold',color=c)
    ax.text(x,y-0.15,d,ha='center',va='center',fontsize=8.6,color='#333')
ax.set_title("图1  打击感要素总览（示意图：整理自帖子与社区资料）",fontsize=14,pad=10)
save(fig,"fig01-elements-overview.png")

# ---------- fig02 hitstop timeline ----------
fig,axs=plt.subplots(3,1,figsize=(11,6.8),sharex=True)
def bar(ax,segs,y=0):
    x=0
    for n,lab,col in segs:
        ax.add_patch(Rectangle((x,y),n,0.8,fc=col,ec='white',lw=1.5)); ax.text(x+n/2,y+.4,f"{lab}\n{n}f",ha='center',va='center',color='w',fontsize=9,weight='bold'); x+=n
    return x
rows=[("挥空（whiff）：无顿帧",[(3,"起手",C['gray']),(2,"判定",C['red']),(4,"收招",C['gray'])]),
("命中·轻击：顿帧 2f（帖子示例）",[(3,"起手",C['gray']),(1,"命中",C['red']),(2,"hitstop",C['purple']),(1,"余",C['red']),(4,"收招",C['gray'])]),
("命中·重击：顿帧 6f（帖子示例）",[(5,"蓄力/起手",C['gray']),(1,"命中",C['red']),(6,"hitstop",C['purple']),(2,"击退起",C['gold']),(6,"收招",C['gray'])])]
for ax,(t,s) in zip(axs,rows):
    ax.set_ylim(-.3,1.3); ax.set_xlim(0,22); ax.axis('off'); ax.text(0,1.1,t,fontsize=11,weight='bold'); bar(ax,s)
axs[2].axis('on'); axs[2].spines[['left','top','right']].set_visible(False); axs[2].set_yticks([]); axs[2].set_xlabel("帧（60fps：1帧≈16.7ms；2f≈33ms，6f=100ms）")
axs[2].set_xticks(range(0,23,2))
fig.suptitle("图2  hitstop 时间轴：命中时双方定格若干帧，之后击退才发生（示意图）",fontsize=14)
fig.text(0.5,-0.01,"数值来源：轻击2帧/重击6帧/终结技8–10帧取自 @noahduck283 帖子；\"击退在顿帧之后\"见 sharik.fr Game Feel Cookbook 对 Hollow Knight 的描述。",ha='center',fontsize=8.5,color='#555')
save(fig,"fig02-hitstop-timeline.png")

# ---------- fig03 trauma ----------
t=np.linspace(0,3,1500); dt=t[1]-t[0]
tr=np.zeros_like(t); cur=0
hits={0.2:0.4,0.9:0.3,1.0:0.3}
for i,tt in enumerate(t):
    for h,a in list(hits.items()):
        if abs(tt-h)<dt/2: cur=min(1,cur+a)
    tr[i]=cur; cur=max(0,cur-1.0*dt)
rng=np.random.default_rng(3)
def smooth(seed,f=9):
    r=np.random.default_rng(seed); k=np.arange(0,int(3*f)+3); v=r.uniform(-1,1,len(k))
    return np.interp(t*f,k,v)
sh=tr**2
fig,axs=plt.subplots(2,2,figsize=(12,7))
ax=axs[0,0]; ax.plot(t,tr,color=C['red'],lw=2,label='trauma（线性衰减）'); ax.plot(t,sh,color=C['blue'],lw=2,label='shake = trauma²'); ax.legend(); ax.set_title("命中叠加 trauma（0.2s/0.9s/1.0s 三次命中）"); ax.set_xlabel("秒"); ax.grid(alpha=.3)
ax=axs[0,1]; x=np.linspace(0,1,100); ax.plot(x,x,color=C['gray'],ls='--',label='线性'); ax.plot(x,x**2,color=C['blue'],lw=2,label='trauma²'); ax.plot(x,x**3,color=C['purple'],lw=2,label='trauma³')
for p in (.3,.6,.9): ax.scatter([p],[p**2],color=C['red'],zorder=5); ax.annotate(f"{p**2*100:.0f}%",(p,p**2),textcoords='offset points',xytext=(-22,6),fontsize=9,color=C['red'])
ax.legend(); ax.set_title("非线性：小命中几乎不震，大命中很猛\n（trauma .30/.60/.90 → 约 9%/36%/81%；若取³则 3%/22%/73%）",fontsize=10); ax.set_xlabel("trauma"); ax.set_ylabel("震幅比例"); ax.grid(alpha=.3)
ax=axs[1,0]; ax.plot(t,sh*np.random.default_rng(1).uniform(-1,1,len(t)),color=C['red'],lw=.6); ax.set_title("每帧随机偏移（不推荐：像静电，且随帧率变快）"); ax.set_ylim(-.35,.35); ax.set_xlabel("秒")
ax=axs[1,1]; ax.plot(t,sh*smooth(5),color=C['green'],lw=1.6); ax.plot(t,sh,color=C['gray'],lw=.8,ls='--'); ax.plot(t,-sh,color=C['gray'],lw=.8,ls='--'); ax.set_title("平滑噪声 × shake（推荐：连续、可调频率）"); ax.set_ylim(-.35,.35); ax.set_xlabel("秒")
fig.suptitle("图3  trauma 屏幕震动（Squirrel Eiserloh, GDC 2016 思路；曲线为自绘示意）",fontsize=14); fig.tight_layout()
save(fig,"fig03-trauma-shake.png")

# ---------- fig04 hit frame sequence ----------
def sprite(ax,x,y,flash=False,lean=0,col="#3a6ea5"):
    c='white' if flash else col
    ax.add_patch(Rectangle((x-.35+lean,y),0.7,1.1,fc=c,ec='k',lw=1.5)); ax.add_patch(Circle((x+lean,y+1.35),.3,fc=c,ec='k',lw=1.5))
def attacker(ax,x,y,ext=0,col="#d9482b",jit=0):
    ax.add_patch(Rectangle((x-.35+jit,y),0.7,1.1,fc=col,ec='k',lw=1.5)); ax.add_patch(Circle((x+jit,y+1.35),.3,fc=col,ec='k',lw=1.5))
    ax.plot([x+jit+.3,x+jit+.3+ext],[y+.8,y+.8],color='k',lw=4)
def frame(ax,title,kind):
    ax.set_xlim(0,6); ax.set_ylim(-.3,3.2); ax.axis('off'); ax.add_patch(Rectangle((0,-.1),6,3.2,fill=False,ec='#999')); ax.plot([0,6],[0,0],color='#555')
    ax.text(3,2.95,title,ha='center',va='top',fontsize=9.5,weight='bold')
    if kind=='pre': attacker(ax,1.3,0,ext=.6); sprite(ax,4.2,0)
    if kind=='hit': attacker(ax,1.9,0,ext=1.3); sprite(ax,4.1,0,flash=False); ax.scatter([3.55],[.8],marker='*',s=500,color=C['gold'],zorder=5)
    if kind=='flash': attacker(ax,1.9,0,ext=1.3,jit=.04); sprite(ax,4.1,0,flash=True,lean=.03); ax.scatter([3.55],[.8],marker='*',s=900,color=C['gold'],zorder=5)
    if kind=='stop': attacker(ax,1.9,0,ext=1.3,jit=-.05); sprite(ax,4.1,0,flash=True,lean=.05); ax.scatter([3.55],[.8],marker='*',s=900,color=C['gold'],zorder=5); [ax.plot([3.55,3.55+d*np.cos(a)],[.8,.8+d*np.sin(a)],color=C['gold'],lw=2) for a in np.linspace(-1,1,7) for d in (.6,)]
    if kind=='knock': attacker(ax,2.3,0,ext=1.0); sprite(ax,4.9,0,flash=False,lean=0,col="#3a6ea5")
    if kind=='debris': attacker(ax,2.5,0,ext=.6); sprite(ax,5.2,0); [ax.add_patch(Rectangle((px,py),.14,.14,fc=C['gold'],ec='k')) for px,py in [(3.9,1.3),(4.2,1.8),(4.0,.5),(4.6,2.1),(3.7,.9)]]
fig,axs=plt.subplots(2,6,figsize=(14,5.6))
titles=["①起手","②命中帧","③闪白+hitstop","④顿帧中(抖动)","⑤击退起","⑥碎块/飘字收尾"]
kinds=['pre','hit','flash','stop','knock','debris']
for i,(t,k) in enumerate(zip(titles,kinds)): frame(axs[0,i],t,k)
# bottom row: no feedback
for i,(t,k) in enumerate(zip(["①起手","②命中帧","③(无反馈)","④(无反馈)","⑤数值变了","⑥敌人突然消失"],['pre','hit','hit','hit','pre','pre'])):
    frame(axs[1,i],t,k if i<4 else 'pre')
    if i==1: pass
    if i>=2: axs[1,i].text(3,1.5,"仿佛\n打空气",ha='center',color='#999',fontsize=11) if i==2 else None
axs[0,0].text(-0.2,1.5,"完整反馈",rotation=90,va='center',fontsize=12,weight='bold',color=C['green'],transform=axs[0,0].transData)
axs[1,0].text(-0.2,1.5,"无反馈",rotation=90,va='center',fontsize=12,weight='bold',color=C['red'],transform=axs[1,0].transData)
fig.suptitle("图4  命中帧序列对比：闪白 → 顿帧 → 击退 → 收尾（示意图，色块人偶）",fontsize=14); fig.tight_layout()
save(fig,"fig04-hit-frame-sequence.png")

# ---------- fig05 hitstop values ----------
data=[("Dead Cells 暴击",1,"medium"),("Hollow Knight 骨钉命中(推测)",6.6,"medium"),("SF6 轻",9,"high"),("SF6 中",11,"high"),("SF6 重",13,"high"),("SSBU 15%伤害无修正",15,"high"),("Hollow Knight type0",27.6,"medium"),("SSBU 上限(cap)",30,"high")]
fig,ax=plt.subplots(figsize=(10,5.2))
ys=np.arange(len(data))[::-1]
for y,(n,f,cf) in zip(ys,data):
    ax.barh(y,f,color=C['blue'] if cf=="high" else C['gold'],alpha=.9); ax.text(f+.4,y,f"{f:g}f ≈ {f/60*1000:.0f}ms",va='center',fontsize=9)
ax.set_yticks(ys); ax.set_yticklabels([d[0] for d in data]); ax.set_xlabel("帧（60fps）"); ax.set_xlim(0,38)
ax.axvline(2,color=C['green'],ls='--'); ax.text(2.2,len(data)-.45,"帖子：轻击2f",color=C['green'],fontsize=8.5)
ax.axvline(6,color=C['purple'],ls='--'); ax.text(6.2,len(data)-.45,"帖子：重击6f",color=C['purple'],fontsize=8.5)
ax.set_title("图5  各游戏 hitstop 数值对比\n蓝=来源可信度 high，金=medium（FeelFrames 汇总；Dead Cells 暴击见开发者 GDC 2019 幻灯片转述）",fontsize=11)
ax.grid(axis='x',alpha=.3); fig.tight_layout(); save(fig,"fig05-hitstop-values.png")

# ---------- fig06 layered audio ----------
sr=22050; tt=np.linspace(0,0.5,int(sr*0.5)); rng=np.random.default_rng(0)
low=np.sin(2*np.pi*70*tt)*np.exp(-tt*18)+0.6*np.sin(2*np.pi*45*tt)*np.exp(-tt*12)
high=(rng.uniform(-1,1,len(tt))*np.exp(-tt*60))*0.7
mix=low+high
bgm_t=np.linspace(-0.3,0.8,400); bgm=np.where(bgm_t<-0.1,1.0,np.where(bgm_t<0.15,0.35,1-(1-0.35)*np.exp(-(bgm_t-0.15)*0)))
bgm=np.interp(bgm_t,[-0.3,-0.12,-0.1,0.15,0.5,0.8],[1,1,0.35,0.35,1,1])
fig,axs=plt.subplots(4,1,figsize=(10,8),sharex=False)
axs[0].plot(tt,low,color=C['red']); axs[0].set_title("低频“肉感”层：40–80Hz 正弦/噪声下扫，衰减较慢（示意）",fontsize=10)
axs[1].plot(tt,high,color=C['blue'],lw=.6); axs[1].set_title("高频“脆响”层：极短噪声/金属瞬态，衰减极快（示意）",fontsize=10)
axs[2].plot(tt,mix,color=C['dark'],lw=.7); axs[2].set_title("叠加后的命中音 = 低频 + 高频 (+ 材质/血肉层可选)",fontsize=10)
axs[3].plot(bgm_t,bgm,color=C['green'],lw=2.5); axs[3].axvline(0,color=C['red'],ls='--'); axs[3].text(0.01,0.1,"命中 t=0",color=C['red']); axs[3].set_ylim(0,1.1); axs[3].set_title("BGM 音量：重击前半拍压低留白，命中后回弹（帖子“前半拍压低背景乐留白”；数值为示意）",fontsize=10); axs[3].set_xlabel("秒")
for a in axs[:3]: a.set_yticks([])
fig.suptitle("图6  分层命中音与 BGM 留白（示意图）",fontsize=14); fig.tight_layout(); save(fig,"fig06-layered-audio.png")

# ---------- fig07 tiers ----------
cols=["顿帧","震屏 trauma","粒子数","闪白","音效层","其他"]
rows=[("小 · 轻击/拾取/UI","无 或 ≤1f","0.10–0.20","0–4","可无","tick 音","—"),
("中 · 普通命中","2–4f（≈35–70ms）","0.30–0.50","6–12","1–2f","2层","击退+伤害数字"),
("大 · 重击/暴击/Boss","6–8f（≈100–130ms，≤上限）","0.70–1.00","20–40","2–3f","3层+压BGM","镜头微推、慢动作")]
fig,ax=plt.subplots(figsize=(12,3.8)); ax.axis('off')
tab=ax.table(cellText=[[r[1],r[2],r[3],r[4],r[5],r[6] if len(r)>6 else ''] for r in [rr[:1]+rr[1:] for rr in rows]] if False else [[r[1],r[2],r[3],r[4],r[5],r[6]] for r in rows],rowLabels=[r[0] for r in rows],colLabels=cols,loc='center',cellLoc='center')
tab.auto_set_font_size(False); tab.set_fontsize(10); tab.scale(1,2.6)
for (i,j),c in tab.get_celld().items():
    if i==0: c.set_facecolor("#2b5fd9"); c.set_text_props(color='w',weight='bold')
    elif i==1: c.set_facecolor("#eef3ff")
    elif i==2: c.set_facecolor("#fff4e0")
    elif i==3: c.set_facecolor("#ffe3de")
ax.set_title("图7  反馈分级配方（经验建议：整合社区区间与帖子数值；须按游戏试玩调整）",fontsize=12)
save(fig,"fig07-feedback-tiers.png")

# ---------- fig08 input buffer / hitstop ----------
fig,ax=plt.subplots(figsize=(11,4.2)); ax.set_xlim(0,30); ax.set_ylim(-1.5,4); ax.axis('off')
def seg(x,w,y,col,txt): ax.add_patch(Rectangle((x,y),w,.8,fc=col,ec='w',lw=1.5)); ax.text(x+w/2,y+.4,txt,ha='center',va='center',color='w',fontsize=9,weight='bold')
ax.text(0,3.4,"攻击A 状态机（模拟冻结）",fontsize=10,weight='bold'); seg(0,6,2.5,C['gray'],"起手"); seg(6,6,2.5,C['purple'],"hitstop（模拟冻结）"); seg(12,6,2.5,C['gray'],"收招"); seg(18,6,2.5,C['green'],"攻击B（顺出）")
ax.text(0,1.7,"输入队列（不冻结）",fontsize=10,weight='bold'); seg(8,3,.8,C['gold'],"按下B")
ax.annotate("",xy=(18,2.5),xytext=(9.5,1.6),arrowprops=dict(arrowstyle="->",color=C['red'],lw=2)); ax.text(12.5,1.3,"缓冲 100–150ms 内的输入，\n在第一个可操作帧自动执行",color=C['red'],fontsize=9)
ax.text(0,-.2,"UI/镜头/音频：用真实时间(不受 time_scale)继续运行；顿帧只冻结参战对象的模拟",fontsize=10,color='#333')
ax.set_title("图8  顿帧期间别吞键：输入缓冲示意（缓冲窗口建议 100–150ms）",fontsize=12)
save(fig,"fig08-input-buffer.png")

# ---------- fig09 architecture ----------
fig,ax=plt.subplots(figsize=(11,4.6)); ax.set_xlim(0,12); ax.set_ylim(0,5); ax.axis('off')
def box(x,y,w,h,t,c): ax.add_patch(FancyBboxPatch((x,y),w,h,boxstyle="round,pad=0.05",fc='white',ec=c,lw=2.4)); ax.text(x+w/2,y+h/2,t,ha='center',va='center',fontsize=9.5)
box(.2,1.9,2.2,1.2,"战斗层\n(判定/伤害)\n只发语义事件\nenemyHit / crit …",C['dark'])
box(3.4,1.6,2.4,1.8,"反馈导演\nFeedbackDirector\n按重要度分档\n频率限制/上限\n可访问性开关",C['red'])
ys=[3.9,3.1,2.3,1.5,.7,-.1]; ch=[("时间 HitStop",C['purple']),("镜头 Shake",C['green']),("视觉 闪白/粒子/残影",C['blue']),("音频 分层/压BGM",C['red']),("触觉 手柄震动",C['gray']),("UI 伤害数字",C['gold'])]
for y,(t,c) in zip([4.0,3.2,2.4,1.6,.8,0.0],ch):
    box(7.2,y,3.2,.65,t,c); ax.annotate("",xy=(7.2,y+.32),xytext=(5.8,2.5),arrowprops=dict(arrowstyle="->",color=c,lw=1.6))
ax.annotate("",xy=(3.4,2.5),xytext=(2.4,2.5),arrowprops=dict(arrowstyle="->",lw=2))
ax.set_title("图9  推荐架构：战斗层发事件，反馈导演分配通道（思路出自 PlumePHP Phaser 战斗反馈文章，示意重绘）",fontsize=11)
save(fig,"fig09-feedback-architecture.png")

# ---------- fig10 radar ----------
labs=["命中确认\n(闪白/特效)","时间(顿帧)","镜头(震屏)","物理(击退/硬直)","音频(分层)","输入响应","力度分级","克制/可访问"]
a=[4,4,3,3,4,3,2,3]; b=[2,1,1,2,1,3,1,2]
ang=np.linspace(0,2*np.pi,len(labs),endpoint=False); ang=np.r_[ang,ang[:1]]
fig=plt.figure(figsize=(7.2,7)); ax=fig.add_subplot(111,polar=True)
for v,c,l in [(a,C['blue'],"示例A：有反馈但不分级"),(b,C['red'],"示例B：基本无反馈")]:
    vv=v+v[:1]; ax.plot(ang,vv,color=c,lw=2,label=l); ax.fill(ang,vv,color=c,alpha=.18)
ax.set_xticks(ang[:-1]); ax.set_xticklabels(labs,fontsize=9); ax.set_ylim(0,5); ax.set_yticks([1,2,3,4,5]); ax.legend(loc='lower center',bbox_to_anchor=(.5,-.18))
ax.set_title("图10  打击感评测雷达（8 项×5 分制，数据为虚构示例）",fontsize=12,pad=24)
save(fig,"fig10-eval-radar.png")
print("done")

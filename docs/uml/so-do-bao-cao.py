"""Chạy từ gốc repo với Python 3, Pillow, fontconfig, Arial và rsvg-convert."""
from pathlib import Path
from html import escape
from math import sqrt
import subprocess as sp
from functools import lru_cache
from PIL import ImageFont

root=Path('report/Báo cáo') if Path('report/Báo cáo').is_dir() else Path('Báo cáo')
out=root/"hinh/luong-du-lieu"
navy="#174566"
ink="#102e45"
blue="#e5f2fc"
green="#d6f3e8"
gold="#fff2ce"
colors=[blue,green,"#fce7db","#e8e4f8",gold,"#def1f3","#f7e4ef","#e7f1d9"]
svg=[]
@lru_cache(None)
def font(s,b):
    path=sp.check_output(["fc-match","-f","%{file}","Arial:style=Bold" if b else "Arial"],text=True)
    return ImageFont.truetype(path,s)
def text(x,y,t,width=200,size=19,b=False,limit=3):
    f=font(size,b)
    lines=['']
    for w in t.split():
        q=(lines[-1]+' '+w).strip()
        if f.getlength(q)>width:lines.append(w)
        else:lines[-1]=q
    assert len(lines)<=limit and lines[0],(t,lines)
    for j,l in enumerate(lines):
        yy=y+size*(.34+1.14*(j-(len(lines)-1)/2))
        svg.append(f'<text x="{x}" y="{yy}" font-family="Arial" font-size="{size}" font-weight="{700 if b else 400}" fill="{ink}" text-anchor="middle">{escape(l)}</text>')
def line(points,arrow=False):
    a='marker-end="url(#arr)"' if arrow else ''
    svg.append('<polyline points="'+' '.join(f'{x},{y}' for x,y in points)+f'" fill="none" stroke="{navy}" stroke-width="2" {a}/>')
def box(x,y,w,h,s,c=blue,size=19,b=False):
    svg.append(f'<rect x="{x-w/2}" y="{y-h/2}" width="{w}" height="{h}" fill="{c}" stroke="{navy}" stroke-width="1.8"/>')
    text(x,y,s,w-10,size,b)
def oval(x,y,rx,ry,t,c):
    svg.append(f'<ellipse cx="{x}" cy="{y}" rx="{rx}" ry="{ry}" fill="{c}" stroke="{navy}" stroke-width="2"/>')
    text(x,y,t,rx*1.61,20,True)
def save(name,h,w=900):
    raw=f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="0 0 {w} {h}"><defs><marker id="arr" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto"><path d="M0,0 L8,4 L0,8 Z" fill="{navy}"/></marker></defs>'+''.join(svg)+'</svg>'
    sp.run(['rsvg-convert','-f','pdf','-o',str(out/(name+'.pdf'))],input=raw.encode(),check=True)
    svg.clear()

names=['Đặt bàn và đón khách','Gọi món và điều phối','Phục vụ và điều chỉnh món','Thay đổi bàn','Kiểm đồ và thanh toán','Quản lý ca và kết thúc phiên','Phân quyền và ghi nhật ký','Quản lý thuế và báo cáo']
leaves=[
['Tiếp nhận đặt bàn','Thay đổi hoặc hủy đặt bàn','Xử lý khách đến muộn hoặc vắng mặt','Đón khách và mở phiên'],
['Gọi món, gửi bếp và quầy','Chế biến và cập nhật trạng thái','Báo hết món','Theo dõi khu vực và món sẵn sàng','Theo dõi món qua QR'],
['Ghi nhận món đã giao','Đổi, hủy và xử lý sự cố món'],
['Chuyển bàn','Ghép bàn và gộp phiên','Tách phiên'],
['Kiểm đồ và lập tạm tính','Thanh toán','Tách hóa đơn','Áp dụng giảm giá','Điều chỉnh và hoàn tiền'],
['Nhận ca và khu vực','Bàn giao và kết thúc ca','Chốt ca thu ngân','Kết thúc phiên','Dọn bàn'],
['Đăng nhập','Quản lý tài khoản và vai trò','Quản lý danh mục và tham số','Phê duyệt bằng PIN','Xem nhật ký'],
['Quản lý thuế suất và xem doanh thu theo nhóm thuế']]
def fdd():
    y=5;num=0;centers=[]
    for i,group in enumerate(leaves):
        start=y
        for label in group:
            num+=1
            h=56 if i==7 else 34
            box(695,y+h/2,400,h,f'{num}. {label}',colors[i],18)
            line([(476,y+h/2),(495,y+h/2)])
            y+=h+5
        mid=(start+y-5)/2
        centers.append(mid)
        line([(476,start+17),(476,y-22)]) if i!=7 else line([(476,mid),(495,mid)])
        line([(449,mid),(476,mid)])
        box(345,mid,208,60,f'{i+1}. {names[i]}',colors[i],18,True)
        y+=14
    for a,b,label in [(0,3,'Phục vụ tại bàn'),(4,7,'Thanh toán và vận hành')]:
        top,bot=centers[a],centers[b];mid=(top+bot)/2
        line([(218,top),(218,bot)])
        for m in centers[a:b+1]:line([(218,m),(241,m)])
        line([(100,mid),(218,mid)])
        box(151,mid,111,97,label,blue,18,True)
        line([(55,640),(55,mid),(95,mid)])
    box(99,639,188,82,'Quản lý phục vụ bàn',green,21,True)
    assert num==30
    save('../use-case/bia-phan-cap',y)
fdd()

nodes={'K':'Khách hàng','P':'Phục vụ','B':'Bếp','Q':'Quầy bia','T':'Thu ngân','M':'Quản ca','N':'Nhân viên','PT':'Phục vụ, thu ngân','BQ':'Bếp, quầy bia',
'1':'D1 Quyền','2':'D2 Bàn','3':'D3 Phiên','4':'D4 Món','5':'D5 Order','6':'D6 Tiền','7':'D7 Ca','8':'D8 Nhật ký','9':'D9 Thuế'}
# Mỗi dòng gồm tiến trình con, các luồng vào, các luồng ra và dữ liệu nội bộ chuyển cho tiến trình kế tiếp.
groups=[
[('Tiếp nhận lịch đặt','PT:Giờ hẹn, số khách;2:Lịch giữ bàn','2:Lượt đặt mới',''),
 ('Cập nhật lượt đặt','PT:Yêu cầu sửa, hủy;2:Hạn giữ chỗ','2:Trạng thái đặt;PT:Kết quả đặt bàn',''),
 ('Xếp bàn và mở phiên','PT:Số khách đến;2:Bàn trống;2:Lịch còn hiệu lực','2:Bàn có khách;3:Phiên mới;PT:Vị trí bàn','')],
[('Ghi lượt gọi','PT:Món và số lượng;3:Phiên đang mở;4:Giá và đơn vị bán','5:Dòng món','Lượt gọi hợp lệ'),
 ('Phân phiếu theo trạm','4:Nơi chế biến','B:Phiếu bếp;Q:Phiếu đồ uống;5:Phiếu đã gửi','Danh sách phiếu'),
 ('Cập nhật chế biến','BQ:Tiến độ, món hết;5:Phiếu đang làm','4:Tình trạng bán;5:Số đã chuẩn bị;P:Món sẵn sàng',''),
 ('Cung cấp tiến độ','K:Mã QR;3:Mã phiên hiệu lực;5:Món đã gửi','K:Trạng thái món','')],
[('Ghi số đã phục vụ','P:Số phần đã giao;5:Số phần sẵn sàng','5:Số đã giao',''),
 ('Kiểm tra yêu cầu đổi, hủy','PT:Yêu cầu, lý do;6:Phần đã thu tiền;5:Dòng món hiện tại','BQ:Yêu cầu dừng','Phần cần xác nhận'),
 ('Xử lý đổi, hủy và miễn tiền','BQ:Số dừng được;M:Quyết định duyệt','5:Số hủy, miễn;8:Lý do điều chỉnh;PT:Kết quả xử lý','')],
[('Tra cứu bàn và phiên','PT:Bàn nguồn, đích;2:Trạng thái bàn;3:Phiên hiện tại','','Bàn và phiên liên quan'),
 ('Kiểm tra điều kiện thay đổi','PT:Phương án chuyển, ghép hoặc tách;6:Khoản đã thu','','Phương án hợp lệ'),
 ('Cập nhật vị trí phục vụ','5:Phiếu đang làm','2:Bàn sau thay đổi;3:Lịch sử sử dụng;BQ:Vị trí mới;PT:Kết quả chuyển bàn;8:Lịch sử thay đổi','')],
[('Đối chiếu đồ trả','PT:Số lượng kiểm;5:Số đã phục vụ','Q:Phiếu trả đồ','Số đề nghị trả'),
 ('Lập tạm tính','Q:Số nhận lại;4:Giá trả chai','5:Số đã trả;PT:Phiếu tạm tính','Số lượng tính tiền'),
 ('Phân bổ hóa đơn','T:Cách tách, mức giảm;M:Quyết định giảm','6:Dòng hóa đơn;8:Lý do giảm','Số phải thu'),
 ('Ghi nhận thanh toán','T:Khoản thu, tham chiếu;6:Số đã trả;9:Thuế suất hiệu lực;7:Ca thu ngân','6:Giao dịch, hóa đơn;T:Hóa đơn, số dư;3:Tình trạng trả tiền','')],
[('Phân công và nhận ca','N:Yêu cầu nhận ca;7:Ca và khu vực','7:Phân công;N:Thông tin đầu ca',''),
 ('Kết thúc phiên và dọn bàn','PT:Xác nhận khách rời;6:Số dư hóa đơn;M:Quyết định thất thu','3:Phiên đã đóng;2:Tình trạng bàn',''),
 ('Bàn giao việc dở','N:Người nhận, ghi chú;3:Phiên đang mở;5:Món chưa xong;6:Hóa đơn còn nợ','N:Biên bản;3:Người phụ trách mới;7:Biên bản bàn giao',''),
 ('Đối soát và chốt ca','T:Tiền đếm, lý do;6:Sổ thu;8:Hủy và miễn tiền;M:Quyết định chốt;7:Ca chờ duyệt','T:Chênh lệch;M:Báo cáo ca;7:Kết quả chốt;8:Lịch sử duyệt','')],
[('Xác thực nhân viên','N:Thông tin đăng nhập;1:Tài khoản, quyền','N:Quyền thao tác;8:Lần đăng nhập sai',''),
 ('Cập nhật quyền và danh mục','M:Tài khoản, giá, cấu hình;1:Quyền quản lý','1:Quyền và tham số;2:Danh mục bàn;4:Thực đơn, giá;8:Lịch sử cập nhật',''),
 ('Xác nhận phê duyệt','M:PIN, quyết định;7:Ca quản lý;1:Quyền quản ca','N:Kết quả duyệt;8:Lịch sử duyệt',''),
 ('Tra cứu nhật ký','M:Tiêu chí tra cứu;8:Bản ghi thao tác','M:Nhật ký theo bộ lọc','')],
[('Kiểm tra kỳ thuế','M:Thuế suất, kỳ áp dụng;9:Khoảng hiệu lực','9:Kỳ thuế mới;8:Lịch sử sửa thuế',''),
 ('Phân loại doanh thu','6:Hóa đơn đã thu;4:Nhóm thuế của món;9:Thuế theo ngày','','Doanh thu từng nhóm'),
 ('Lập báo cáo thuế','M:Kỳ báo cáo','M:Doanh thu và thuế','')]]
def flows(s):
    return [v.split(':',1) for v in s.split(';') if v]
def endpoint(k,x,y):
    if k.isdigit():
        for dy in [-17,17]:line([(x-76,y+dy),(x+76,y+dy)])
        text(x,y,nodes[k],150,19,True)
    else:box(x,y,152,45,nodes[k],blue,18,True)
def process(title,inp,outputs,y,c,step,ry=None):
    n=max(len(inp),len(outputs))
    ry=ry or max(62,n*step/2+5)
    oval(450,y,111,ry,title,c)
    for side,items in [(-1,inp),(1,outputs)]:
        for j,(k,label) in enumerate(items):
            dy=(j-(len(items)-1)/2)*step
            x=450+side*111*sqrt(1-(dy/ry)**2)
            yy=y+dy
            endpoint(k,450+side*368,yy)
            line(sorted([(450+side*292,yy),(x,yy)]),True)
            text(450+side*201,yy-24,label,173,18,False,2)
    return ry
def dfd():
    for i,rows in enumerate(groups):
        ins=[];outs=[];y=8
        for j,(title,a,b,link) in enumerate(rows):
            aa,bb=flows(a),flows(b)
            ins+=aa;outs+=bb
            radius=max(62,max(len(aa),len(bb))*60/2+5)
            process(f'{i+1}.{j+1} '+title,aa,bb,y+radius,colors[i],60)
            y+=2*radius
            if not link and j<len(rows)-1:y+=45
            if link:
                line([(450,y),(450,y+67)],True)
                text(613,y+33,link,300,18,True)
                y+=67
        save('m1-'+str(i+1),y+8)
        # Giữ nguyên mọi luồng qua biên khi gom các tiến trình con.
        h=max(len(ins),len(outs))*61+28
        process(f'{i+1}. '+names[i],ins,outs,h/2,colors[i],61)
        save('m0-'+str(i+1),h)
dfd()

# Ngữ cảnh gộp các luồng cùng vai trò. Các trao đổi về ca và xác thực áp dụng cho cả năm vai trò.
context=[
('K','Mã QR','Trạng thái món'),
('P','Lịch, bàn, món, số giao, đổi, hủy, trả','Phiên, vị trí bàn, tiến độ, tạm tính'),
('B','Tiến độ, món hết, số dừng được','Phiếu bếp, yêu cầu dừng, vị trí mới'),
('Q','Tiến độ, món hết, số dừng và nhận lại','Phiếu quầy, vị trí, yêu cầu dừng và trả'),
('T','Bàn, món, đổi trả, thu, giảm, chốt','Phiên, hóa đơn, số dư, chênh lệch'),
('M','Cấu hình, duyệt, tra cứu, kỳ báo cáo','Nhật ký, báo cáo ca và thuế'),
('N','Thông tin đăng nhập, nhận ca và bàn giao','Quyền, biên bản, kết quả duyệt')]
oval(450,430,113,418,'0. Quản lý phục vụ bàn tại Bia hơi Tự Lo',green)
for j,(k,a,b) in enumerate(context):
    y=76+j*118
    for side,label in [(-1,a),(1,b)]:
        xx=450+side*113*sqrt(1-((y-430)/418)**2)
        endpoint(k,450+368*side,y)
        line(sorted([(450+292*side,y),(xx,y)]),True)
        text(450+201*side,y-36,label,174,18,False,3)
save('ngu-canh',864)

# Các tiến trình chia sẻ dữ liệu qua cùng kho. Mỗi hàng biểu diễn một đường trao đổi.
def overview():
    for i,(a,b,k,s,t) in enumerate([
        (1,2,'3','Phiên mới','Phiên đang mở'),
        (2,3,'5','Số đã chuẩn bị','Số phần sẵn sàng'),
        (4,6,'3','Lịch sử sử dụng','Phiên đang mở'),
        (3,5,'5','Số đã giao','Số đã phục vụ'),
        (5,8,'6','Giao dịch, hóa đơn','Hóa đơn đã thu'),
        (8,5,'9','Kỳ thuế mới','Thuế suất hiệu lực'),
        (5,6,'6','Giao dịch, hóa đơn','Sổ thu'),
        (6,7,'8','Lịch sử duyệt','Bản ghi thao tác')]):
        y=68+i*143
        assert any([k,s] in flows(o) for _,_,o,_ in groups[a-1])
        assert any([k,t] in flows(q) for _,q,_,_ in groups[b-1])
        for x,p in [(106,a),(794,b)]:oval(x,y,103,63,str(p)+'. '+names[p-1],colors[p-1])
        endpoint(k,450,y)
        for left,right,lab in [(209,374,s),(526,691,t)]:
            line([(left,y),(right,y)],True)
            text((left+right)/2,y-26,lab,160,18)
    save('tong-hop',1140)
overview()

# ER theo ký pháp Chen. Bội số ở mỗi đầu cho biết số thực thể tại đầu đó trên một thực thể đầu kia.
def chen(file,entities,rels):
    def pos(k):return (113+337*(k%3),46+201*(k//3))
    for a,b,rel,ca,cb in rels:
        x,y=pos(a);u,v=pos(b)
        assert x==u or y==v
        mx,my=(x+u)/2,(y+v)/2
        line([(x,y),(u,v)])
        rw,rh=(72,41) if x==u else (71,45)
        svg.append(f'<polygon points="{mx-rw},{my} {mx},{my-rh} {mx+rw},{my} {mx},{my+rh}" fill="{green}" stroke="{navy}" stroke-width="2"/>')
        text(mx,my,rel,102,18,True,2)
        for xx,yy,card in [(x,y,ca),(u,v,cb)]:
            if x==u:text(xx+31,yy+(45 if yy<my else -45),card,61,17)
            else:text(xx+(93 if xx<mx else -93),yy-17,card,64,17)
    for i,label in enumerate(entities):
        if label:box(*pos(i),151,58,label,blue,19,True)
    save(file,92+201*((len(entities)-1)//3))
chen('er-ban',['Khu vực','Bàn','Lượt đặt','Phiếu chế biến','Phiên phục vụ','Tài khoản','Dòng món','Lượt gọi','', 'Đơn vị bán','Món','Nhóm thuế'],[
 (0,1,'gồm','1','0..*'),(1,2,'giữ chỗ','1..*','0..*'),(1,4,'sử dụng','1..*','0..*'),
 (4,5,'phụ trách','0..*','1'),(4,7,'phát sinh','1','0..*'),(3,6,'ghi','0..1','1..*'),(6,7,'gồm','0..*','1'),
 (6,9,'chọn','0..*','1'),(9,10,'bán theo','1..*','1'),(10,11,'thuộc','0..*','1')])
chen('er-tien',['Dòng món','Hóa đơn','Phiên phục vụ','Yêu cầu hủy','Khoản thu','Tài khoản','Bản chốt','Ca làm việc','Biên bản giao','', 'Khu vực','Phần bổ sung'],[
 (0,1,'phân bổ','0..*','0..*'),(1,2,'lập cho','0..*','1'),(0,3,'phát sinh','1','0..*'),
 (1,4,'thanh toán','1','0..*'),(4,7,'ghi trong','0..*','1'),(2,5,'phụ trách','0..*','1'),(6,7,'đối soát','0..1','1'),
 (7,8,'lập','1','0..1'),(7,10,'phân công','0..*','0..*'),(8,11,'gồm','1','0..*')])

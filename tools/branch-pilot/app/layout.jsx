import "../../../components/home/public-home.css"
import "./style.css"

export const metadata={title:"Shenzhen Waqia · SEN",icons:{icon:"/waqia/assets/waqia-logo.webp"},robots:{index:false,follow:false}}
export default function Layout({children}){
  return <html lang="zh-Hans"><body>{children}</body></html>
}

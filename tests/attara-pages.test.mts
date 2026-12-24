import test from 'node:test'
import assert from 'node:assert/strict'
import {readPage,writePage,hasFields} from '../lib/attara/pages.ts'

test('the site profile defaults and old plain text coexist',()=>{
  const old={title:'Contact','body':'Previously published copy'}
  assert.deepEqual(readPage('about',old).body,old.body)
  assert.equal(readPage('company').title,'Al Attara Fragrance and Perfume')
  assert.equal(readPage('contact').fields.person,'Mr. Sajid Shofiq')
  assert.equal(hasFields('identity'),false)
  assert.equal(hasFields('constructor'),false)
})
test('page fields round trip without replacing unspecified contact values',()=>{
  const form=new FormData()
  form.set('whatsapp','+1 202 555 0102')
  form.set('personBn','নতুন নাম')
  form.set('facebook','')
  const copy=writePage('contact','English copy',form)
  assert.ok(copy.body)
  const row={title:'Contact',body:copy.body}
  const result=readPage('contact',row)
  assert.equal(result.body,'English copy')
  assert.equal(result.fields.personBn,'নতুন নাম')
  assert.equal(result.fields.facebook,'')
  assert.equal(result.fields.phone,readPage('contact').fields.phone)
  const again=writePage('contact','Updated',new FormData(),row)
  assert.ok(again.body)
  assert.deepEqual(readPage('contact',{...row,body:again.body}).fields,result.fields)
})
test('invalid email, telephone and social links are rejected',()=>{
  for(const [k,v] of [['email','a@b'],['phone','abc'],['whatsapp','12345'],['facebook','javascript:bad'],['facebook','https://facebook.com.example.test'],['facebook','https://foo@www.facebook.com/']]){
    const form=new FormData()
    form.set(k,v)
    assert.ok(writePage('contact','Text',form).error)
  }
})

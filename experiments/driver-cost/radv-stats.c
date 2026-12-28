#include <vulkan/vulkan.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>
#define X(c) do{VkResult r=(c); if(r){printf("ERR %s %d\n",#c,r);return 1;}}while(0)
static uint32_t*rd(const char*p,size_t*n){FILE*f=fopen(p,"rb");if(!f)exit(9);fseek(f,0,2);*n=ftell(f);rewind(f);uint32_t*b=malloc(*n);if(fread(b,1,*n,f)!=*n)exit(9);fclose(f);return b;}
int main(int c,char**v){
 VkApplicationInfo ai={VK_STRUCTURE_TYPE_APPLICATION_INFO};ai.apiVersion=VK_API_VERSION_1_3;
 VkInstanceCreateInfo ici={VK_STRUCTURE_TYPE_INSTANCE_CREATE_INFO};ici.pApplicationInfo=&ai;VkInstance I;X(vkCreateInstance(&ici,0,&I));
 uint32_t n=1;VkPhysicalDevice P;VkResult er=vkEnumeratePhysicalDevices(I,&n,&P);if(er<0||!n){printf("no device %d\n",er);return 1;}
 VkPhysicalDeviceProperties pr;vkGetPhysicalDeviceProperties(P,&pr);
 if(c<3){printf("device %s\n",pr.deviceName);return 0;}
 VkPhysicalDevicePipelineExecutablePropertiesFeaturesKHR ex={VK_STRUCTURE_TYPE_PHYSICAL_DEVICE_PIPELINE_EXECUTABLE_PROPERTIES_FEATURES_KHR};
 VkPhysicalDeviceVulkan13Features f3={VK_STRUCTURE_TYPE_PHYSICAL_DEVICE_VULKAN_1_3_FEATURES,&ex};VkPhysicalDeviceVulkan12Features f2={VK_STRUCTURE_TYPE_PHYSICAL_DEVICE_VULKAN_1_2_FEATURES,&f3};
 VkPhysicalDeviceVulkan11Features f1={VK_STRUCTURE_TYPE_PHYSICAL_DEVICE_VULKAN_1_1_FEATURES,&f2};VkPhysicalDeviceFeatures2 F={VK_STRUCTURE_TYPE_PHYSICAL_DEVICE_FEATURES_2,&f1};
 vkGetPhysicalDeviceFeatures2(P,&F);
 float q=1;VkDeviceQueueCreateInfo qi={VK_STRUCTURE_TYPE_DEVICE_QUEUE_CREATE_INFO};qi.queueCount=1;qi.pQueuePriorities=&q;
 const char*e[]={"VK_KHR_pipeline_executable_properties"};
 VkDeviceCreateInfo di={VK_STRUCTURE_TYPE_DEVICE_CREATE_INFO,&F};di.queueCreateInfoCount=1;di.pQueueCreateInfos=&qi;di.enabledExtensionCount=1;di.ppEnabledExtensionNames=e;VkDevice D;X(vkCreateDevice(P,&di,0,&D));
 if(!strcmp(v[1],"-c")){size_t z;uint32_t*b=rd(v[2],&z);VkShaderModuleCreateInfo s={VK_STRUCTURE_TYPE_SHADER_MODULE_CREATE_INFO};s.codeSize=z;s.pCode=b;VkShaderModule m;X(vkCreateShaderModule(D,&s,0,&m));
  VkDescriptorSetLayout L[4];VkDescriptorSetLayoutBinding bs[4][64];int nb[4]={0};
  for(int i=4;i+2<c;i+=3){int g=atoi(v[i]);VkDescriptorSetLayoutBinding x={atoi(v[i+1]),atoi(v[i+2]),1,VK_SHADER_STAGE_ALL,0};bs[g][nb[g]++]=x;}
  for(int g=0;g<4;g++){VkDescriptorSetLayoutCreateInfo li={VK_STRUCTURE_TYPE_DESCRIPTOR_SET_LAYOUT_CREATE_INFO};li.bindingCount=nb[g];li.pBindings=bs[g];X(vkCreateDescriptorSetLayout(D,&li,0,&L[g]));}
  VkPushConstantRange pc={VK_SHADER_STAGE_ALL,0,128};VkPipelineLayoutCreateInfo pi={VK_STRUCTURE_TYPE_PIPELINE_LAYOUT_CREATE_INFO};pi.setLayoutCount=4;pi.pSetLayouts=L;pi.pushConstantRangeCount=1;pi.pPushConstantRanges=&pc;VkPipelineLayout PL;X(vkCreatePipelineLayout(D,&pi,0,&PL));
  VkComputePipelineCreateInfo cp={VK_STRUCTURE_TYPE_COMPUTE_PIPELINE_CREATE_INFO,0,VK_PIPELINE_CREATE_CAPTURE_STATISTICS_BIT_KHR};VkPipelineShaderStageCreateInfo ss={VK_STRUCTURE_TYPE_PIPELINE_SHADER_STAGE_CREATE_INFO,0,0,VK_SHADER_STAGE_COMPUTE_BIT,m,v[3]};cp.stage=ss;cp.layout=PL;
  struct timespec a,z2;clock_gettime(CLOCK_MONOTONIC,&a);VkPipeline G;X(vkCreateComputePipelines(D,0,1,&cp,0,&G));clock_gettime(CLOCK_MONOTONIC,&z2);
  printf("{\"compile_ms\":%.1f",(z2.tv_sec-a.tv_sec)*1e3+(z2.tv_nsec-a.tv_nsec)/1e6);
  PFN_vkGetPipelineExecutableStatisticsKHR gs=(void*)vkGetDeviceProcAddr(D,"vkGetPipelineExecutableStatisticsKHR");VkPipelineExecutableInfoKHR xi={VK_STRUCTURE_TYPE_PIPELINE_EXECUTABLE_INFO_KHR,0,G,0};uint32_t n=64;VkPipelineExecutableStatisticKHR t[64];memset(t,0,sizeof t);for(int i=0;i<64;i++)t[i].sType=VK_STRUCTURE_TYPE_PIPELINE_EXECUTABLE_STATISTIC_KHR;gs(D,&xi,&n,t);
  for(uint32_t i=0;i<n;i++)printf(",\"%s\":%lu",t[i].name,t[i].value.u64);puts("}");return 0;}
 VkShaderModule m[2];char*names[2]={v[2],v[4]};
 for(int i=0;i<2;i++){size_t z;uint32_t*b=rd(v[1+2*i],&z);VkShaderModuleCreateInfo s={VK_STRUCTURE_TYPE_SHADER_MODULE_CREATE_INFO};s.codeSize=z;s.pCode=b;X(vkCreateShaderModule(D,&s,0,&m[i]));}
 VkDescriptorSetLayoutBinding b={0,VK_DESCRIPTOR_TYPE_UNIFORM_BUFFER,1,VK_SHADER_STAGE_ALL_GRAPHICS,0};
 VkDescriptorSetLayoutCreateInfo li={VK_STRUCTURE_TYPE_DESCRIPTOR_SET_LAYOUT_CREATE_INFO};li.bindingCount=1;li.pBindings=&b;VkDescriptorSetLayout L;X(vkCreateDescriptorSetLayout(D,&li,0,&L));
 VkPushConstantRange pc={VK_SHADER_STAGE_ALL_GRAPHICS,0,128};
 VkPipelineLayoutCreateInfo pi={VK_STRUCTURE_TYPE_PIPELINE_LAYOUT_CREATE_INFO};pi.setLayoutCount=1;pi.pSetLayouts=&L;pi.pushConstantRangeCount=1;pi.pPushConstantRanges=&pc;VkPipelineLayout PL;X(vkCreatePipelineLayout(D,&pi,0,&PL));
 VkPipelineShaderStageCreateInfo st[2]={{VK_STRUCTURE_TYPE_PIPELINE_SHADER_STAGE_CREATE_INFO,0,0,VK_SHADER_STAGE_VERTEX_BIT,m[0],names[0]},{VK_STRUCTURE_TYPE_PIPELINE_SHADER_STAGE_CREATE_INFO,0,0,VK_SHADER_STAGE_FRAGMENT_BIT,m[1],names[1]}};
 VkPipelineVertexInputStateCreateInfo vi={VK_STRUCTURE_TYPE_PIPELINE_VERTEX_INPUT_STATE_CREATE_INFO};
 VkPipelineInputAssemblyStateCreateInfo ia={VK_STRUCTURE_TYPE_PIPELINE_INPUT_ASSEMBLY_STATE_CREATE_INFO};ia.topology=VK_PRIMITIVE_TOPOLOGY_TRIANGLE_LIST;
 VkPipelineViewportStateCreateInfo vp={VK_STRUCTURE_TYPE_PIPELINE_VIEWPORT_STATE_CREATE_INFO};vp.viewportCount=vp.scissorCount=1;
 VkPipelineRasterizationStateCreateInfo rs={VK_STRUCTURE_TYPE_PIPELINE_RASTERIZATION_STATE_CREATE_INFO};rs.lineWidth=1;
 VkPipelineMultisampleStateCreateInfo ms={VK_STRUCTURE_TYPE_PIPELINE_MULTISAMPLE_STATE_CREATE_INFO};ms.rasterizationSamples=1;
 VkPipelineColorBlendAttachmentState ca={0};ca.colorWriteMask=15;VkPipelineColorBlendStateCreateInfo cb={VK_STRUCTURE_TYPE_PIPELINE_COLOR_BLEND_STATE_CREATE_INFO};cb.attachmentCount=1;cb.pAttachments=&ca;
 VkDynamicState ds[2]={VK_DYNAMIC_STATE_VIEWPORT,VK_DYNAMIC_STATE_SCISSOR};VkPipelineDynamicStateCreateInfo dy={VK_STRUCTURE_TYPE_PIPELINE_DYNAMIC_STATE_CREATE_INFO};dy.dynamicStateCount=2;dy.pDynamicStates=ds;
 VkFormat fm=VK_FORMAT_R8G8B8A8_UNORM;VkPipelineRenderingCreateInfo ri={VK_STRUCTURE_TYPE_PIPELINE_RENDERING_CREATE_INFO};ri.colorAttachmentCount=1;ri.pColorAttachmentFormats=&fm;
 VkGraphicsPipelineCreateInfo gp={VK_STRUCTURE_TYPE_GRAPHICS_PIPELINE_CREATE_INFO,&ri,VK_PIPELINE_CREATE_CAPTURE_STATISTICS_BIT_KHR};gp.stageCount=2;gp.pStages=st;gp.pVertexInputState=&vi;gp.pInputAssemblyState=&ia;gp.pViewportState=&vp;gp.pRasterizationState=&rs;gp.pMultisampleState=&ms;gp.pColorBlendState=&cb;gp.pDynamicState=&dy;gp.layout=PL;
 struct timespec a,z;clock_gettime(CLOCK_MONOTONIC,&a);VkPipeline G;X(vkCreateGraphicsPipelines(D,0,1,&gp,0,&G));clock_gettime(CLOCK_MONOTONIC,&z);
 printf("%s compile_ms=%.1f",pr.deviceName,(z.tv_sec-a.tv_sec)*1e3+(z.tv_nsec-a.tv_nsec)/1e6);
 PFN_vkGetPipelineExecutableStatisticsKHR gs=(void*)vkGetDeviceProcAddr(D,"vkGetPipelineExecutableStatisticsKHR");PFN_vkGetPipelineExecutablePropertiesKHR gx=(void*)vkGetDeviceProcAddr(D,"vkGetPipelineExecutablePropertiesKHR");
 VkPipelineInfoKHR in={VK_STRUCTURE_TYPE_PIPELINE_INFO_KHR,0,G};uint32_t k=8;VkPipelineExecutablePropertiesKHR xp[8];memset(xp,0,sizeof xp);for(int i=0;i<8;i++)xp[i].sType=VK_STRUCTURE_TYPE_PIPELINE_EXECUTABLE_PROPERTIES_KHR;gx(D,&in,&k,xp);
 for(uint32_t j=0;j<k;j++){if(!(xp[j].stages&VK_SHADER_STAGE_FRAGMENT_BIT))continue;VkPipelineExecutableInfoKHR xi={VK_STRUCTURE_TYPE_PIPELINE_EXECUTABLE_INFO_KHR,0,G,j};uint32_t s=64;VkPipelineExecutableStatisticKHR t[64];memset(t,0,sizeof t);for(int i=0;i<64;i++)t[i].sType=VK_STRUCTURE_TYPE_PIPELINE_EXECUTABLE_STATISTIC_KHR;gs(D,&xi,&s,t);for(uint32_t i=0;i<s;i++)printf(" | %s=%lu",t[i].name,t[i].value.u64);}
 puts("");return 0;}

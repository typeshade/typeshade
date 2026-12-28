#include <vulkan/vulkan.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#define MAX_SETS 8
#define MAX_BINDINGS 128
#define MAX_ATTRIBUTES 32
#define MAX_TARGETS 8
#define PUSH_BYTES 128

#define CHECK(call)                                  \
  do {                                               \
    VkResult result = (call);                        \
    if (result) {                                    \
      fprintf(stderr, "%s: %d\n", #call, result);    \
      exit(1);                                       \
    }                                                \
  } while (0)

static VkDevice device;
static VkDescriptorSetLayoutBinding bindings[MAX_SETS][MAX_BINDINGS];
static uint32_t binding_count[MAX_SETS];
static VkVertexInputBindingDescription vertex_bindings[MAX_ATTRIBUTES];
static VkVertexInputAttributeDescription attributes[MAX_ATTRIBUTES];
static uint32_t attribute_count;
static VkFormat targets[MAX_TARGETS];
static uint32_t target_count;

static VkShaderModule load_module(const char *path) {
  FILE *file = fopen(path, "rb");
  if (!file) {
    perror(path);
    exit(1);
  }
  fseek(file, 0, SEEK_END);
  size_t size = ftell(file);
  rewind(file);
  uint32_t *code = malloc(size);
  if (fread(code, 1, size, file) != size) exit(1);
  fclose(file);
  VkShaderModuleCreateInfo info = {VK_STRUCTURE_TYPE_SHADER_MODULE_CREATE_INFO};
  info.codeSize = size;
  info.pCode = code;
  VkShaderModule module;
  CHECK(vkCreateShaderModule(device, &info, 0, &module));
  free(code);
  return module;
}

static void add_binding(uint32_t set, uint32_t binding, VkDescriptorType type) {
  if (set >= MAX_SETS || binding_count[set] >= MAX_BINDINGS) exit(1);
  for (uint32_t i = 0; i < binding_count[set]; i++)
    if (bindings[set][i].binding == binding) return;
  VkDescriptorSetLayoutBinding entry = {binding, type, 1, VK_SHADER_STAGE_ALL, 0};
  bindings[set][binding_count[set]++] = entry;
}

static void read_layout(int argc, char **argv, int i) {
  while (i < argc) {
    if (!strcmp(argv[i], "b") && i + 3 < argc) {
      add_binding(atoi(argv[i + 1]), atoi(argv[i + 2]), atoi(argv[i + 3]));
      i += 4;
    } else if (!strcmp(argv[i], "a") && i + 2 < argc && attribute_count < MAX_ATTRIBUTES) {
      uint32_t n = attribute_count++;
      VkVertexInputBindingDescription b = {n, 16, VK_VERTEX_INPUT_RATE_VERTEX};
      VkVertexInputAttributeDescription a = {atoi(argv[i + 1]), n, atoi(argv[i + 2]), 0};
      vertex_bindings[n] = b;
      attributes[n] = a;
      i += 3;
    } else if (!strcmp(argv[i], "t") && i + 1 < argc && target_count < MAX_TARGETS) {
      targets[target_count++] = atoi(argv[i + 1]);
      i += 2;
    } else {
      fprintf(stderr, "bad argument %s\n", argv[i]);
      exit(1);
    }
  }
}

static VkPipelineLayout make_layout(void) {
  VkDescriptorSetLayout sets[MAX_SETS];
  for (int set = 0; set < MAX_SETS; set++) {
    VkDescriptorSetLayoutCreateInfo info = {VK_STRUCTURE_TYPE_DESCRIPTOR_SET_LAYOUT_CREATE_INFO};
    info.bindingCount = binding_count[set];
    info.pBindings = bindings[set];
    CHECK(vkCreateDescriptorSetLayout(device, &info, 0, &sets[set]));
  }
  VkPushConstantRange range = {VK_SHADER_STAGE_ALL, 0, PUSH_BYTES};
  VkPipelineLayoutCreateInfo info = {VK_STRUCTURE_TYPE_PIPELINE_LAYOUT_CREATE_INFO};
  info.setLayoutCount = MAX_SETS;
  info.pSetLayouts = sets;
  info.pushConstantRangeCount = 1;
  info.pPushConstantRanges = &range;
  VkPipelineLayout layout;
  CHECK(vkCreatePipelineLayout(device, &info, 0, &layout));
  return layout;
}

static VkPipelineShaderStageCreateInfo stage_of(VkShaderStageFlagBits bit, const char *path,
                                                const char *entry) {
  VkPipelineShaderStageCreateInfo stage = {VK_STRUCTURE_TYPE_PIPELINE_SHADER_STAGE_CREATE_INFO};
  stage.stage = bit;
  stage.module = load_module(path);
  stage.pName = entry;
  return stage;
}

static VkPipeline compute_pipeline(const char *path, const char *entry) {
  VkComputePipelineCreateInfo info = {VK_STRUCTURE_TYPE_COMPUTE_PIPELINE_CREATE_INFO};
  info.flags = VK_PIPELINE_CREATE_CAPTURE_STATISTICS_BIT_KHR;
  info.stage = stage_of(VK_SHADER_STAGE_COMPUTE_BIT, path, entry);
  info.layout = make_layout();
  VkPipeline pipeline;
  CHECK(vkCreateComputePipelines(device, 0, 1, &info, 0, &pipeline));
  return pipeline;
}

static VkPipeline graphics_pipeline(char **argv) {
  VkPipelineShaderStageCreateInfo stages[2];
  stages[0] = stage_of(VK_SHADER_STAGE_VERTEX_BIT, argv[2], argv[3]);
  stages[1] = stage_of(VK_SHADER_STAGE_FRAGMENT_BIT, argv[4], argv[5]);
  VkPipelineVertexInputStateCreateInfo input = {
      VK_STRUCTURE_TYPE_PIPELINE_VERTEX_INPUT_STATE_CREATE_INFO};
  input.vertexBindingDescriptionCount = attribute_count;
  input.pVertexBindingDescriptions = vertex_bindings;
  input.vertexAttributeDescriptionCount = attribute_count;
  input.pVertexAttributeDescriptions = attributes;
  VkPipelineInputAssemblyStateCreateInfo assembly = {
      VK_STRUCTURE_TYPE_PIPELINE_INPUT_ASSEMBLY_STATE_CREATE_INFO};
  assembly.topology = VK_PRIMITIVE_TOPOLOGY_TRIANGLE_LIST;
  VkPipelineViewportStateCreateInfo viewport = {
      VK_STRUCTURE_TYPE_PIPELINE_VIEWPORT_STATE_CREATE_INFO};
  viewport.viewportCount = 1;
  viewport.scissorCount = 1;
  VkPipelineRasterizationStateCreateInfo raster = {
      VK_STRUCTURE_TYPE_PIPELINE_RASTERIZATION_STATE_CREATE_INFO};
  raster.lineWidth = 1;
  VkPipelineMultisampleStateCreateInfo samples = {
      VK_STRUCTURE_TYPE_PIPELINE_MULTISAMPLE_STATE_CREATE_INFO};
  samples.rasterizationSamples = VK_SAMPLE_COUNT_1_BIT;
  VkPipelineColorBlendAttachmentState attachments[MAX_TARGETS];
  memset(attachments, 0, sizeof attachments);
  for (uint32_t i = 0; i < target_count; i++) attachments[i].colorWriteMask = 15;
  VkPipelineColorBlendStateCreateInfo blend = {
      VK_STRUCTURE_TYPE_PIPELINE_COLOR_BLEND_STATE_CREATE_INFO};
  blend.attachmentCount = target_count;
  blend.pAttachments = attachments;
  VkDynamicState states[2] = {VK_DYNAMIC_STATE_VIEWPORT, VK_DYNAMIC_STATE_SCISSOR};
  VkPipelineDynamicStateCreateInfo dynamic = {VK_STRUCTURE_TYPE_PIPELINE_DYNAMIC_STATE_CREATE_INFO};
  dynamic.dynamicStateCount = 2;
  dynamic.pDynamicStates = states;
  VkPipelineRenderingCreateInfo rendering = {VK_STRUCTURE_TYPE_PIPELINE_RENDERING_CREATE_INFO};
  rendering.colorAttachmentCount = target_count;
  rendering.pColorAttachmentFormats = targets;
  VkGraphicsPipelineCreateInfo info = {VK_STRUCTURE_TYPE_GRAPHICS_PIPELINE_CREATE_INFO};
  info.pNext = &rendering;
  info.flags = VK_PIPELINE_CREATE_CAPTURE_STATISTICS_BIT_KHR;
  info.stageCount = 2;
  info.pStages = stages;
  info.pVertexInputState = &input;
  info.pInputAssemblyState = &assembly;
  info.pViewportState = &viewport;
  info.pRasterizationState = &raster;
  info.pMultisampleState = &samples;
  info.pColorBlendState = &blend;
  info.pDynamicState = &dynamic;
  info.layout = make_layout();
  VkPipeline pipeline;
  CHECK(vkCreateGraphicsPipelines(device, 0, 1, &info, 0, &pipeline));
  return pipeline;
}

static void print_statistics(VkPipeline pipeline) {
  PFN_vkGetPipelineExecutablePropertiesKHR properties =
      (void *)vkGetDeviceProcAddr(device, "vkGetPipelineExecutablePropertiesKHR");
  PFN_vkGetPipelineExecutableStatisticsKHR statistics =
      (void *)vkGetDeviceProcAddr(device, "vkGetPipelineExecutableStatisticsKHR");
  VkPipelineInfoKHR info = {VK_STRUCTURE_TYPE_PIPELINE_INFO_KHR, 0, pipeline};
  uint32_t count = 8;
  VkPipelineExecutablePropertiesKHR executables[8];
  memset(executables, 0, sizeof executables);
  for (int i = 0; i < 8; i++)
    executables[i].sType = VK_STRUCTURE_TYPE_PIPELINE_EXECUTABLE_PROPERTIES_KHR;
  CHECK(properties(device, &info, &count, executables));
  for (uint32_t e = 0; e < count; e++) {
    VkPipelineExecutableInfoKHR which = {VK_STRUCTURE_TYPE_PIPELINE_EXECUTABLE_INFO_KHR, 0,
                                         pipeline, e};
    uint32_t n = 64;
    VkPipelineExecutableStatisticKHR values[64];
    memset(values, 0, sizeof values);
    for (int i = 0; i < 64; i++)
      values[i].sType = VK_STRUCTURE_TYPE_PIPELINE_EXECUTABLE_STATISTIC_KHR;
    CHECK(statistics(device, &which, &n, values));
    printf("{\"stages\":%u", executables[e].stages);
    for (uint32_t i = 0; i < n; i++)
      if (values[i].format == VK_PIPELINE_EXECUTABLE_STATISTIC_FORMAT_UINT64_KHR)
        printf(",\"%s\":%llu", values[i].name, (unsigned long long)values[i].value.u64);
    puts("}");
  }
}

int main(int argc, char **argv) {
  VkApplicationInfo application = {VK_STRUCTURE_TYPE_APPLICATION_INFO};
  application.apiVersion = VK_API_VERSION_1_3;
  VkInstanceCreateInfo instance_info = {VK_STRUCTURE_TYPE_INSTANCE_CREATE_INFO};
  instance_info.pApplicationInfo = &application;
  VkInstance instance;
  CHECK(vkCreateInstance(&instance_info, 0, &instance));
  uint32_t found = 1;
  VkPhysicalDevice physical;
  VkResult enumerated = vkEnumeratePhysicalDevices(instance, &found, &physical);
  if (enumerated < 0 || !found) {
    fprintf(stderr, "no Vulkan device\n");
    return 1;
  }
  if (argc < 2) {
    VkPhysicalDeviceProperties described;
    vkGetPhysicalDeviceProperties(physical, &described);
    puts(described.deviceName);
    return 0;
  }
  VkPhysicalDevicePipelineExecutablePropertiesFeaturesKHR executable = {
      VK_STRUCTURE_TYPE_PHYSICAL_DEVICE_PIPELINE_EXECUTABLE_PROPERTIES_FEATURES_KHR};
  VkPhysicalDeviceVulkan13Features v13 = {
      VK_STRUCTURE_TYPE_PHYSICAL_DEVICE_VULKAN_1_3_FEATURES, &executable};
  VkPhysicalDeviceVulkan12Features v12 = {
      VK_STRUCTURE_TYPE_PHYSICAL_DEVICE_VULKAN_1_2_FEATURES, &v13};
  VkPhysicalDeviceVulkan11Features v11 = {
      VK_STRUCTURE_TYPE_PHYSICAL_DEVICE_VULKAN_1_1_FEATURES, &v12};
  VkPhysicalDeviceFeatures2 features = {VK_STRUCTURE_TYPE_PHYSICAL_DEVICE_FEATURES_2, &v11};
  vkGetPhysicalDeviceFeatures2(physical, &features);
  float priority = 1;
  VkDeviceQueueCreateInfo queue = {VK_STRUCTURE_TYPE_DEVICE_QUEUE_CREATE_INFO};
  queue.queueCount = 1;
  queue.pQueuePriorities = &priority;
  const char *extensions[] = {VK_KHR_PIPELINE_EXECUTABLE_PROPERTIES_EXTENSION_NAME};
  VkDeviceCreateInfo device_info = {VK_STRUCTURE_TYPE_DEVICE_CREATE_INFO, &features};
  device_info.queueCreateInfoCount = 1;
  device_info.pQueueCreateInfos = &queue;
  device_info.enabledExtensionCount = 1;
  device_info.ppEnabledExtensionNames = extensions;
  CHECK(vkCreateDevice(physical, &device_info, 0, &device));
  if (!strcmp(argv[1], "compute") && argc >= 4) {
    read_layout(argc, argv, 4);
    print_statistics(compute_pipeline(argv[2], argv[3]));
  } else if (!strcmp(argv[1], "graphics") && argc >= 6) {
    read_layout(argc, argv, 6);
    print_statistics(graphics_pipeline(argv));
  } else {
    fprintf(stderr, "usage: radv-stats compute|graphics ...\n");
    return 1;
  }
  return 0;
}

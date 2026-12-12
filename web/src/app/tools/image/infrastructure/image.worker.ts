/// <reference lib="webworker" />
import { serveTool } from '../../../core/tool-runner/worker-host';
import { ImageJob, ImageResult } from '../domain/image-format';
import { convertImage } from './image-convert';

serveTool<ImageJob, ImageResult>((job) => convertImage(job));

/// <reference lib="webworker" />
import { serveTool } from '../../../core/tool-runner/worker-host';
import { VideoJob, VideoResult } from '../domain/video-format';
import { convertVideo } from './video-convert';

serveTool<VideoJob, VideoResult>((job, progress) => convertVideo(job, progress));
